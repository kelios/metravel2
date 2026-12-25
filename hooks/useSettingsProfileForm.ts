import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  normalizeProfileName,
  updateUserProfile,
  type UpdateUserProfilePayload,
} from '@/api/user';
import { ApiError } from '@/api/client';
import { showToast } from '@/utils/toast';
import { openExternalUrl } from '@/utils/externalLinks';
import type { PreferredMessenger } from '@/api/telegramLink';
import {
  isTelegramAuthorityCurrent,
  useConfirmTelegramAuth,
  useMyTelegramLink,
  useStartTelegramAuth,
  useUpdateTelegramLink,
} from '@/hooks/useTelegramLinkApi';
import type { useUserProfile } from '@/hooks/useUserProfile';
import { captureSettingsOwnerScope } from '@/utils/settingsOwnerScope';
import { getCatalogMatchScopeKey, getNoCatalogMatchScope, subscribeCatalogMatchScope } from '@/utils/catalogMatchScope';
import { translate as i18nT } from '@/i18n'


type UserProfile = ReturnType<typeof useUserProfile>['profile'];

const normalizeTelegramUsername = (value: unknown) => String(value ?? '').trim().replace(/^@/, '');

interface UseSettingsProfileFormArgs {
  userId?: string | null;
  username?: string | null;
  profile: UserProfile;
  setProfile: ReturnType<typeof useUserProfile>['setProfile'];
  setAvatarPreviewUrl: (url: string) => void;
}

export function useSettingsProfileForm({
  userId,
  username,
  profile: fetchedProfile,
  setProfile,
  setAvatarPreviewUrl,
}: UseSettingsProfileFormArgs) {
  // A stale query result cannot hydrate the draft of a different owner.
  const profile = userId && fetchedProfile && String(fetchedProfile.user) === userId ? fetchedProfile : null;
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [youtube, setYoutube] = useState('');
  const [instagram, setInstagram] = useState('');
  const [twitter, setTwitter] = useState('');
  const [vk, setVk] = useState('');
  const [emailNotifyComments, setEmailNotifyComments] = useState(false);
  const [emailNotifyMessages, setEmailNotifyMessages] = useState(false);
  const [profileSaving, setProfileSaving] = useState(false);
  const mountedRef = useRef(true);
  const ownerRef = useRef(userId);
  const scopeToken = useMemo(() => ({ owner: userId }), [userId]);
  const activeToken = useRef<typeof scopeToken | null>(null);
  // Монотонный счётчик сохранений: после await коммитит только последнее,
  // чтобы поздний ответ saveProfile/saveEmailNotifications не затирал другую секцию.
  const saveSeqRef = useRef(0);
  // «Грязное» состояние и актуальные значения тоглов — для чтения из эффекта/хендлеров
  // без перезапуска эффекта на каждое нажатие.
  const hasUnsavedChangesRef = useRef(false);
  // Форма уже гидрирована из профиля хотя бы раз. Без этого флага первичная
  // загрузка блокировалась guard'ом hasUnsavedChanges: пустая форма «грязная»
  // относительно непустого профиля ещё до гидрации.
  const hydratedRef = useRef(false);
  const emailNotifyCommentsRef = useRef(false);
  const emailNotifyMessagesRef = useRef(false);

  const telegramQueryClient = useQueryClient();
  const [telegramUsername, setTelegramUsernameState] = useState('');
  // A committed authority activation is never reused, even if the same local
  // session later receives a fresh successful response after an owner refusal.
  const [telegramLease, setTelegramLease] = useState<object | null>(null);
  const [pendingAuthToken, setPendingAuthToken] = useState<string | null>(null);
  const telegramSessionKey = useSyncExternalStore(subscribeCatalogMatchScope, getCatalogMatchScopeKey, getNoCatalogMatchScope);
  const telegramDraft = useRef<{ key: string | null; owner: string | null | undefined; baseline: string | null; value: string; lease: object | null; pendingToken: string | null; authorityRevision: number }>({
    key: null, owner: undefined, baseline: null, value: '', lease: null, pendingToken: null, authorityRevision: 0,
  });

  useLayoutEffect(() => {
    mountedRef.current = true;
    activeToken.current = scopeToken;
    const draft = telegramDraft.current;
    return () => {
      mountedRef.current = false;
      activeToken.current = null;
      // StrictMode cleanup/setup is another committed activation, not a way
      // to revive a previously retained Telegram handler or in-flight scope.
      draft.lease = null;
      draft.baseline = null;
      draft.value = '';
      draft.pendingToken = null;
    };
  }, [scopeToken]);

  // The screen also keys its private subtree by owner. This reset protects the
  // hook itself if it stays mounted with changed props.
  useLayoutEffect(() => {
    if (ownerRef.current === userId) return;
    ownerRef.current = userId;
    saveSeqRef.current += 1;
    hydratedRef.current = false;
    hasUnsavedChangesRef.current = false;
    setFirstName('');
    setLastName('');
    setYoutube('');
    setInstagram('');
    setTwitter('');
    setVk('');
    setEmailNotifyComments(false);
    setEmailNotifyMessages(false);
    setProfileSaving(false);
    setTelegramUsernameState('');
    setPendingAuthToken(null);
    setAvatarPreviewUrl('');
  }, [userId, setAvatarPreviewUrl]);

  const captureScope = useCallback(() =>
    captureSettingsOwnerScope(userId, () =>
      mountedRef.current && activeToken.current === scopeToken,
    ),
  [scopeToken, userId]);

  useEffect(() => {
    if (!profile) return;
    // Аватар не редактируется в текстовых полях — синхронизируем всегда.
    setAvatarPreviewUrl(profile.avatar || '');
    // Не затираем поля, которые пользователь отредактировал, но не сохранил:
    // загрузка аватара на этом же экране триггерит refresh профиля и иначе
    // сбросила бы несохранённый ввод. Но первичную гидрацию пропускать нельзя —
    // до неё пустая форма всегда «грязная» относительно непустого профиля.
    if (hydratedRef.current && hasUnsavedChangesRef.current) return;
    setFirstName(normalizeProfileName(profile.first_name));
    setLastName(normalizeProfileName(profile.last_name));
    setYoutube(profile.youtube || '');
    setInstagram(profile.instagram || '');
    setTwitter(profile.twitter || '');
    setVk(profile.vk || '');
    setEmailNotifyComments(Boolean(profile.email_notify_comments));
    setEmailNotifyMessages(Boolean(profile.email_notify_messages));
    hydratedRef.current = true;
  }, [profile, userId, setAvatarPreviewUrl]);

  const derivedDisplayName = useMemo(() => {
    const first = normalizeProfileName(firstName);
    const last = normalizeProfileName(lastName);
    const full = `${first} ${last}`.trim();
    return full || normalizeProfileName(username) || i18nT('profile:app.tabs.profile.defaultUserName');
  }, [firstName, lastName, username]);

  const hasUnsavedChanges = useMemo(() => {
    if (!profile) return false;
    const norm = (v: unknown) => String(v ?? '').trim();
    return (
      norm(firstName) !== norm(profile.first_name) ||
      norm(lastName) !== norm(profile.last_name) ||
      norm(youtube) !== norm(profile.youtube) ||
      norm(instagram) !== norm(profile.instagram) ||
      norm(twitter) !== norm(profile.twitter) ||
      norm(vk) !== norm(profile.vk) ||
      emailNotifyComments !== Boolean(profile.email_notify_comments) ||
      emailNotifyMessages !== Boolean(profile.email_notify_messages)
    );
  }, [emailNotifyComments, emailNotifyMessages, firstName, instagram, lastName, profile, twitter, vk, youtube]);

  // Render-phase «latest»-снимки: эффект/хендлеры читают актуальные значения без
  // повторного запуска эффекта на каждое нажатие.
  hasUnsavedChangesRef.current = hasUnsavedChanges;
  emailNotifyCommentsRef.current = emailNotifyComments;
  emailNotifyMessagesRef.current = emailNotifyMessages;

  const saveProfile = useCallback(async () => {
    const scope = captureScope();
    if (!scope || !profile) return;
    const seq = ++saveSeqRef.current;
    setProfileSaving(true);
    try {
      const payload: UpdateUserProfilePayload = {
        first_name: normalizeProfileName(firstName),
        last_name: normalizeProfileName(lastName),
        youtube,
        instagram,
        twitter,
        vk,
        email_notify_comments: emailNotifyComments,
        email_notify_messages: emailNotifyMessages,
      };
      const saved = await updateUserProfile(scope.owner, payload, scope.beforeFetch);
      // Вытеснено более новым сохранением или unmount — не коммитим (иначе устаревший
      // ответ затрёт другую секцию).
      if (!scope.isCurrent() || seq !== saveSeqRef.current) return;
      setProfile(saved, Object.keys(payload) as (keyof UpdateUserProfilePayload)[]);
      showToast({ type: 'success', text1: i18nT('profile:hooks.useSettingsProfileForm.profil_obnovlen_cf1dea9c'), visibilityTime: 3000 });
    } catch (error) {
      if (!scope.isCurrent() || seq !== saveSeqRef.current) return;
      const message = error instanceof ApiError ? error.message : i18nT('profile:hooks.useSettingsProfileForm.ne_udalos_obnovit_profil_71aacb1a');
      showToast({ type: 'error', text1: i18nT('profile:hooks.useSettingsProfileForm.oshibka_d3c70bab'), text2: message, visibilityTime: 4000 });
    } finally {
      if (mountedRef.current && seq === saveSeqRef.current) setProfileSaving(false);
    }
  }, [captureScope, emailNotifyComments, emailNotifyMessages, firstName, instagram, lastName, profile, setProfile, twitter, vk, youtube]);

  const saveEmailNotifications = useCallback(
    async (nextComments: boolean, nextMessages: boolean) => {
      const scope = captureScope();
      if (!scope || !profile) return;
      setEmailNotifyComments(nextComments);
      setEmailNotifyMessages(nextMessages);
      const seq = ++saveSeqRef.current;
      setProfileSaving(true);
      try {
        const payload: UpdateUserProfilePayload = {
          email_notify_comments: nextComments,
          email_notify_messages: nextMessages,
        };
        const saved = await updateUserProfile(scope.owner, payload, scope.beforeFetch);
        if (!scope.isCurrent() || seq !== saveSeqRef.current) return;
        setProfile(saved, Object.keys(payload) as (keyof UpdateUserProfilePayload)[]);
        showToast({ type: 'success', text1: i18nT('profile:hooks.useSettingsProfileForm.nastroyki_uvedomleniy_sohraneny_9c74887c'), visibilityTime: 2000 });
      } catch (error) {
        if (!scope.isCurrent() || seq !== saveSeqRef.current) return;
        setEmailNotifyComments(Boolean(profile?.email_notify_comments));
        setEmailNotifyMessages(Boolean(profile?.email_notify_messages));
        const message = error instanceof ApiError ? error.message : i18nT('profile:hooks.useSettingsProfileForm.ne_udalos_obnovit_nastroyki_uvedomleniy_ad5d8355');
        showToast({ type: 'error', text1: i18nT('profile:hooks.useSettingsProfileForm.oshibka_d3c70bab'), text2: message, visibilityTime: 4000 });
      } finally {
        if (mountedRef.current && seq === saveSeqRef.current) setProfileSaving(false);
      }
    },
    [captureScope, profile, setProfile],
  );

  const handleEmailNotifyCommentsChange = useCallback(
    (nextValue: boolean) => {
      // Берём актуальное значение соседнего тогла из ref (а не из stale-замыкания).
      void saveEmailNotifications(nextValue, emailNotifyMessagesRef.current);
    },
    [saveEmailNotifications],
  );

  const handleEmailNotifyMessagesChange = useCallback(
    (nextValue: boolean) => {
      void saveEmailNotifications(emailNotifyCommentsRef.current, nextValue);
    },
    [saveEmailNotifications],
  );

  // ── Telegram-привязка (FE-421) ────────────────────────────────────────────
  const { data: telegramLink, isLoading: telegramLoading, sessionKey: querySessionKey, authorityRevision } = useMyTelegramLink();
  const updateTelegram = useUpdateTelegramLink();
  const startTelegram = useStartTelegramAuth();
  const confirmTelegram = useConfirmTelegramAuth();

  const captureTelegramScope = useCallback(() => {
    const liveAuthority = () => telegramDraft.current.lease === telegramLease &&
      isTelegramAuthorityCurrent(telegramQueryClient, userId, telegramSessionKey, authorityRevision);
    if (!telegramLease || !telegramSessionKey || !liveAuthority()) return null;
    const scope = captureSettingsOwnerScope(userId, () => mountedRef.current && activeToken.current === scopeToken && liveAuthority());
    return scope ? { ...scope, sessionKey: telegramSessionKey, authorityRevision } : null;
  }, [scopeToken, telegramLease, telegramSessionKey, authorityRevision, userId, telegramQueryClient]);

  const setTelegramUsername = useCallback((value: string) => {
    if (!captureTelegramScope() || telegramDraft.current.key !== telegramSessionKey || telegramDraft.current.baseline === null) return;
    telegramDraft.current.value = value;
    setTelegramUsernameState(value);
  }, [captureTelegramScope, telegramSessionKey]);

  useLayoutEffect(() => {
    const draft = telegramDraft.current;
    const retire = () => {
      draft.lease = null;
      draft.baseline = null;
      draft.value = '';
      draft.pendingToken = null;
      setTelegramUsernameState('');
      setTelegramLease(null);
      setPendingAuthToken(null);
    };
    if (draft.key !== telegramSessionKey || draft.owner !== userId || draft.authorityRevision !== authorityRevision) {
      // Session-keyed query provenance, never a response timestamp, fences hydration.
      draft.key = telegramSessionKey;
      draft.owner = userId;
      draft.authorityRevision = authorityRevision;
      retire();
    }
    // A definitive owner rejection masks data without changing the local key.
    // Retire the entire activation before any retained callback can send a command.
    if (!telegramSessionKey || telegramSessionKey !== getCatalogMatchScopeKey() || !captureScope() || querySessionKey !== telegramSessionKey || !telegramLink || !isTelegramAuthorityCurrent(telegramQueryClient, userId, telegramSessionKey, authorityRevision)) {
      if (draft.lease !== null) retire();
      return;
    }
    if (draft.lease === null) {
      draft.lease = {};
      draft.pendingToken = null;
      setPendingAuthToken(null);
      setTelegramLease(draft.lease);
    }
    const fresh = telegramLink.telegramUsername ?? '';
    const freshNormalized = normalizeTelegramUsername(fresh);
    const currentNormalized = normalizeTelegramUsername(draft.value);
    const previous = draft.baseline;
    draft.baseline = freshNormalized;
    if (previous === null || currentNormalized === previous || currentNormalized === freshNormalized) {
      draft.value = fresh;
      setTelegramUsernameState(fresh);
      return;
    }
    if (previous !== freshNormalized) {
      void showToast({ type: 'info', text1: i18nT('profile:hooks.useSettingsProfileForm.telegram_refetch_conflict'), visibilityTime: 4000 });
    }
  }, [captureScope, telegramLink, telegramLink?.telegramUsername, telegramSessionKey, querySessionKey, authorityRevision, userId, telegramQueryClient]);

  const telegramReady = Boolean(telegramLease && telegramDraft.current.lease === telegramLease && telegramLink) && telegramDraft.current.key === telegramSessionKey && telegramDraft.current.owner === userId && querySessionKey === telegramSessionKey && telegramDraft.current.authorityRevision === authorityRevision && isTelegramAuthorityCurrent(telegramQueryClient, userId, telegramSessionKey, authorityRevision);
  const telegramVerified = telegramReady && (telegramLink?.telegramVerified ?? false);
  const preferredMessenger: PreferredMessenger | null = telegramReady ? telegramLink?.preferredMessenger ?? null : null;

  const telegramUsernameDirty = useMemo(() => {
    return telegramReady && normalizeTelegramUsername(telegramUsername) !== normalizeTelegramUsername(telegramLink?.telegramUsername);
  }, [telegramReady, telegramUsername, telegramLink?.telegramUsername]);

  const telegramBusy =
    telegramLoading || !telegramReady ||
    updateTelegram.isPending ||
    startTelegram.isPending ||
    confirmTelegram.isPending;

  const saveTelegramUsername = useCallback(() => {
    const scope = captureTelegramScope();
    if (!scope || telegramDraft.current.key !== telegramSessionKey || telegramDraft.current.baseline === null) return;
    updateTelegram.mutate(
      { input: { telegramUsername: telegramDraft.current.value }, scope },
      {
        onSuccess: () => {
          if (scope.isCurrent()) showToast({ type: 'success', text1: i18nT('profile:hooks.useSettingsProfileForm.telegram_sohranen_2f6d1b99'), visibilityTime: 2000 });
        },
        onError: (error) => {
          if (!scope.isCurrent()) return;
          const message = error instanceof ApiError ? error.message : i18nT('profile:hooks.useSettingsProfileForm.ne_udalos_sohranit_telegram_6a429442');
          showToast({ type: 'error', text1: i18nT('profile:hooks.useSettingsProfileForm.oshibka_d3c70bab'), text2: message, visibilityTime: 4000 });
        },
      },
    );
  }, [captureTelegramScope, telegramSessionKey, updateTelegram]);

  const startTelegramAuth = useCallback(() => {
    const scope = captureTelegramScope();
    if (!scope || telegramDraft.current.key !== telegramSessionKey || telegramDraft.current.baseline === null) return;
    startTelegram.mutate(scope, {
      onSuccess: async ({ deeplink }) => {
        if (!scope.isCurrent()) return;
        // Достаём токен из ?start=<token> для последующего confirm.
        let token: string | null = null;
        try {
          const startParam = new URL(deeplink).searchParams.get('start');
          token = startParam && startParam.length > 0 ? startParam : null;
        } catch {
          token = null;
        }
        telegramDraft.current.pendingToken = token;
        setPendingAuthToken(token);
        await openExternalUrl(deeplink);
      },
      onError: (error) => {
        if (!scope.isCurrent()) return;
        const message = error instanceof ApiError ? error.message : i18nT('profile:hooks.useSettingsProfileForm.ne_udalos_otkryt_telegram_40f00994');
        showToast({ type: 'error', text1: i18nT('profile:hooks.useSettingsProfileForm.oshibka_d3c70bab'), text2: message, visibilityTime: 4000 });
      },
    });
  }, [captureTelegramScope, telegramSessionKey, startTelegram]);

  const confirmTelegramAuth = useCallback(() => {
    const scope = captureTelegramScope();
    const token = telegramDraft.current.pendingToken;
    if (!token || !scope || telegramDraft.current.key !== telegramSessionKey || telegramDraft.current.baseline === null) return;
    confirmTelegram.mutate({ token, scope }, {
      onSuccess: () => {
        if (!scope.isCurrent() || telegramDraft.current.pendingToken !== token) return;
        telegramDraft.current.pendingToken = null;
        setPendingAuthToken(null);
        showToast({ type: 'success', text1: i18nT('profile:hooks.useSettingsProfileForm.telegram_podtverzhden_b62c389d'), visibilityTime: 2000 });
      },
      onError: (error) => {
        if (!scope.isCurrent()) return;
        const message = error instanceof ApiError ? error.message : i18nT('profile:hooks.useSettingsProfileForm.ne_udalos_podtverdit_telegram_37c42e4b');
        showToast({ type: 'error', text1: i18nT('profile:hooks.useSettingsProfileForm.oshibka_d3c70bab'), text2: message, visibilityTime: 4000 });
      },
    });
  }, [captureTelegramScope, telegramSessionKey, confirmTelegram]);

  const changePreferredMessenger = useCallback(
    (next: PreferredMessenger) => {
      const scope = captureTelegramScope();
      if (next === preferredMessenger || !scope || telegramDraft.current.key !== telegramSessionKey || telegramDraft.current.baseline === null) return;
      updateTelegram.mutate(
        { input: { preferredMessenger: next }, scope },
        {
          onError: (error) => {
            if (!scope.isCurrent()) return;
            const message =
              error instanceof ApiError ? error.message : i18nT('profile:hooks.useSettingsProfileForm.ne_udalos_sohranit_messendzher_51f6dc54');
            showToast({ type: 'error', text1: i18nT('profile:hooks.useSettingsProfileForm.oshibka_d3c70bab'), text2: message, visibilityTime: 4000 });
          },
        },
      );
    },
    [captureTelegramScope, telegramSessionKey, preferredMessenger, updateTelegram],
  );

  return {
    firstName,
    setFirstName,
    lastName,
    setLastName,
    youtube,
    setYoutube,
    instagram,
    setInstagram,
    twitter,
    setTwitter,
    vk,
    setVk,
    emailNotifyComments,
    emailNotifyMessages,
    profileSaving,
    derivedDisplayName,
    hasUnsavedChanges,
    saveProfile,
    handleEmailNotifyCommentsChange,
    handleEmailNotifyMessagesChange,
    // Telegram-привязка (FE-421)
    telegramUsername: telegramReady ? telegramUsername : '',
    setTelegramUsername,
    telegramVerified,
    preferredMessenger,
    telegramUsernameDirty,
    telegramBusy,
    telegramAwaitingConfirm: telegramReady && pendingAuthToken != null,
    saveTelegramUsername,
    startTelegramAuth,
    confirmTelegramAuth,
    changePreferredMessenger,
  };
}
