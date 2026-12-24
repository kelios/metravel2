// components/achievements/ShareBadgeSheet.tsx
// Лист «Поделиться» медалью/наградой (Sprint 12, #384). Переиспользует паттерн
// ShareButtons: каналы открываются ТОЛЬКО через @/utils/externalLinks (guard
// :external-links зелёный), копирование — expo-clipboard, нативный шаринг — Web
// Share API / RN Share. Карточку (image_url) и публичную ссылку (public_url) берём
// из createShareCard (#382, мок-фолбэк до деплоя BE). UTM-атрибуция и события —
// #458 (buildShareLink + trackBadge*). Премиум-превью редких наград — #385.

import { memo, useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  Share,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Feather from '@expo/vector-icons/Feather';
import * as Clipboard from 'expo-clipboard';

import BottomSheet from '@/components/ui/BottomSheet'

import { DESIGN_TOKENS } from '@/constants/designSystem';
import { useThemedColors } from '@/hooks/useTheme';
import type { Badge } from '@/api/achievements';
import { createShareCard, type ShareCard } from '@/api/achievementsShare';
import ShareCardPreview from '@/components/achievements/ShareCardPreview';
import { openExternalUrlInNewTab } from '@/utils/externalLinks';
import { downloadUrlOnWeb } from '@/utils/downloadUrlOnWeb';
import {
  buildShareLink,
  buildShareUtm,
  type ShareChannel,
} from '@/utils/achievementShare';
import {
  trackBadgeShareOpened,
  trackBadgeShared,
  trackShareCardClick,
} from '@/utils/gamificationAnalytics';
import { showToast } from '@/utils/toast';
import ModalToastHost from '@/components/ui/ModalToastHost';
import { devWarn } from '@/utils/logger';
import { translate as i18nT } from '@/i18n'
import { useQueryOwner } from '@/hooks/useQueryOwner'
import { useCommittedSettingsOwnerScope } from '@/hooks/useCommittedSettingsOwnerScope'
import { getCatalogMatchScopeKey, getNoCatalogMatchScope, subscribeCatalogMatchScope } from '@/utils/catalogMatchScope'
import { authTransitionAbort } from '@/utils/authTransition'


export interface ShareBadgeSubject {
  achievementId: number;
  slug: string;
  badge: Badge;
  ownerName?: string;
  reason?: string;
  dateLabel?: string;
  isRare?: boolean;
}

interface Props {
  visible: boolean;
  onClose: () => void;
  subject: ShareBadgeSubject | null;
  context?: 'profile' | 'detail' | 'card';
}

const shareText = (name: string): string =>
  i18nT('achievements:components.achievements.ShareBadgeSheet.moe_dostizhenie_na_metravel_value1_soberi_sv_ffd07055', { value1: name });

function ShareBadgeSheet({ visible, onClose, subject, context = 'detail' }: Props) {
  const colors = useThemedColors();
  const styles = getStyles(colors);

  const owner = useQueryOwner();
  const sessionKey = useSyncExternalStore(subscribeCatalogMatchScope, getCatalogMatchScopeKey, getNoCatalogMatchScope);
  const achievementId = subject?.achievementId;
  const slug = subject?.slug;
  const name = subject?.badge.name;
  const isRare = Boolean(subject?.isRare);
  const template = isRare ? 'rare' : 'default';
  const lease = useCommittedSettingsOwnerScope(owner, JSON.stringify([visible, achievementId, slug, name, template, context]));
  type Opening = { owner: string | null; sessionKey: string | null; retired: boolean };
  type Request = { current: () => boolean; lease: typeof lease; opening: Opening };
  type Result = { request: Request; status: 'loading' | 'ready' | 'error'; card?: ShareCard };
  const [opening, setOpening] = useState<Opening | null>(null);
  const latest = useRef<Request | null>(null);
  const [result, setResult] = useState<Result | null>(null);

  // A visible sheet is owned by the session that opened it, not by a later login.
  useLayoutEffect(() => {
    if (!visible) {
      latest.current = null;
      setOpening(null);
      return;
    }
    setOpening(previous => previous ?? { owner, sessionKey, retired: false });
  }, [visible, owner, sessionKey]);

  const eligible = Boolean(visible && opening && !opening.retired && owner && sessionKey &&
    opening.owner === owner && opening.sessionKey === sessionKey && lease.getScope());

  const loadCard = useCallback(async () => {
    const scope = lease.getScope();
    if (!eligible || !opening || opening.retired || !scope || achievementId == null || slug == null) return;
    const request: Request = {
      lease,
      opening,
      current: () => latest.current === request && !opening.retired &&
        opening.sessionKey === getCatalogMatchScopeKey() && scope.isCurrent(),
    };
    latest.current = request;
    const beforeFetch = () => {
      if (!request.current()) throw authTransitionAbort();
      scope.beforeFetch();
    };
    setResult({ request, status: 'loading' });
    try {
      const card = await createShareCard({
        achievementId,
        template,
        utm: buildShareUtm('copy', slug),
      }, beforeFetch);
      if (request.current()) setResult({ request, card, status: 'ready' });
    } catch (error) {
      if (!request.current()) return;
      devWarn('[ShareBadgeSheet] create share card failed', error);
      setResult({ request, status: 'error' });
    }
  }, [eligible, opening, lease, achievementId, slug, template]);

  useEffect(() => {
    if (!eligible || !opening || opening.retired || opening.sessionKey !== getCatalogMatchScopeKey() ||
      !lease.getScope() || achievementId == null || slug == null) return;
    trackBadgeShareOpened({ achievementId, slug, isRare, context });
    void loadCard();
    return () => {
      if (latest.current?.lease === lease) latest.current = null;
    };
  }, [eligible, opening, achievementId, slug, isRare, context, lease, loadCard]);

  const close = useCallback(() => {
    if (opening) opening.retired = true;
    latest.current = null;
    setResult(null);
    onClose();
  }, [opening, onClose]);

  const activeResult = eligible && result?.request.lease === lease && result.request.opening === opening &&
    result.request.current() ? result : null;
  const status = activeResult?.status ?? (eligible ? 'loading' : 'idle');
  const retry = useCallback(() => {
    if (activeResult?.status === 'error' && activeResult.request.current()) return loadCard();
    return undefined;
  }, [activeResult, loadCard]);
  const ready = activeResult?.status === 'ready' ? activeResult : null;
  const canShare = useCallback(() => Boolean(ready?.card && ready.request.current()), [ready]);
  const linkFor = useCallback((channel: ShareChannel): string => {
    if (!canShare()) return '';
    return buildShareLink(ready?.card?.publicUrl || ready?.card?.imageUrl || '', { channel, slug: slug ?? '' });
  }, [ready, slug, canShare]);

  const fireShared = useCallback((channel: ShareChannel) => {
    if (!canShare() || achievementId == null || slug == null) return false;
    trackBadgeShared({ achievementId, slug, channel, template });
    return true;
  }, [canShare, achievementId, slug, template]);

  const handleCopy = useCallback(async () => {
    const link = linkFor('copy');
    if (!link) return;
    try {
      await Clipboard.setStringAsync(link);
      if (!fireShared('copy')) return;
      showToast({ type: 'success', text1: i18nT('achievements:components.achievements.ShareBadgeSheet.ssylka_skopirovana_1a73551f'), visibilityTime: 2000 });
    } catch (error) {
      if (!canShare()) return;
      devWarn('[ShareBadgeSheet] copy failed', error);
      showToast({ type: 'error', text1: i18nT('achievements:components.achievements.ShareBadgeSheet.ne_udalos_skopirovat_7fef3468'), visibilityTime: 2500 });
    }
  }, [linkFor, fireShared, canShare]);

  const handleTelegram = useCallback(async () => {
    if (achievementId == null || slug == null || name == null) return;
    const link = linkFor('telegram');
    if (!link) return;
    const url = `https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent(shareText(name))}`;
    const ok = await openExternalUrlInNewTab(url);
    if (ok && fireShared('telegram')) trackShareCardClick({ achievementId, slug, channel: 'telegram' });
  }, [linkFor, achievementId, slug, name, fireShared]);

  const handleFacebook = useCallback(async () => {
    if (achievementId == null || slug == null) return;
    const link = linkFor('facebook');
    if (!link) return;
    const url = `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(link)}`;
    const ok = await openExternalUrlInNewTab(url, {
      windowFeatures: 'width=600,height=500,noopener,noreferrer',
    });
    if (ok && fireShared('facebook')) trackShareCardClick({ achievementId, slug, channel: 'facebook' });
  }, [linkFor, achievementId, slug, fireShared]);

  const handleNativeShare = useCallback(async () => {
    if (name == null) return;
    const link = linkFor('native');
    if (!link) return;
    const message = `${shareText(name)} ${link}`;
    try {
      if (Platform.OS === 'web') {
        if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
          await navigator.share({ title: name, text: shareText(name), url: link });
          fireShared('native');
        }
        return;
      }
      await Share.share({ message, title: name });
      fireShared('native');
    } catch (error: unknown) {
      if (canShare() && (error as { name?: string })?.name !== 'AbortError') {
        devWarn('[ShareBadgeSheet] native share failed', error);
      }
    }
  }, [linkFor, name, fireShared, canShare]);

  const handleDownload = useCallback(() => {
    if (!canShare() || !ready?.card?.imageUrl) return;
    const ok = downloadUrlOnWeb(ready.card.imageUrl, {
      filename: `metravel-${slug || achievementId}.png`,
    });
    if (ok && fireShared('download')) {
      showToast({ type: 'success', text1: i18nT('achievements:components.achievements.ShareBadgeSheet.kartinka_sohranena_418e29df'), visibilityTime: 2000 });
    }
  }, [ready, slug, achievementId, fireShared, canShare]);

  if (!subject) return null;

  const canUseWebShare =
    Platform.OS === 'web' &&
    typeof navigator !== 'undefined' &&
    typeof navigator.share === 'function';

  type ChannelButton = {
    key: string;
    label: string;
    icon: keyof typeof Feather.glyphMap;
    onPress: () => void;
    color: string;
  };

  const channels: ChannelButton[] = [
    {
      key: 'copy',
      label: i18nT('achievements:components.achievements.ShareBadgeSheet.kopirovat_ssylku_cf15e625'),
      icon: 'link',
      onPress: handleCopy,
      color: colors.textMuted,
    },
    {
      key: 'telegram',
      label: i18nT('achievements:components.achievements.ShareBadgeSheet.telegram_c65a02fe'),
      icon: 'send',
      onPress: handleTelegram,
      color: colors.accent,
    },
    {
      key: 'facebook',
      label: i18nT('achievements:components.achievements.ShareBadgeSheet.facebook_8957c24a'),
      icon: 'facebook',
      onPress: handleFacebook,
      color: colors.info,
    },
  ];

  if (Platform.OS === 'web') {
    channels.push({
      key: 'download',
      label: i18nT('achievements:components.achievements.ShareBadgeSheet.sohranit_kartinku_32f98ead'),
      icon: 'download',
      onPress: handleDownload,
      color: colors.success,
    });
  }

  if (canUseWebShare || Platform.OS !== 'web') {
    channels.push({
      key: 'native',
      label: i18nT('achievements:components.achievements.ShareBadgeSheet.esche_882f48d9'),
      icon: 'share-2',
      onPress: handleNativeShare,
      color: colors.primaryText,
    });
  }

  return (
    <BottomSheet
      visible={visible}
      onClose={close}
      title={i18nT('achievements:components.achievements.ShareBadgeSheet.podelitsya_dostizheniem_75a70bc0')}
      panelStyle={{ maxHeight: '90%' }}
      modalContent={<ModalToastHost visible={visible} />}
    >
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.body}>
        {eligible ? <ShareCardPreview
          testID="share-card-preview"
          subject={{
            badge: subject.badge,
            ownerName: subject.ownerName,
            reason: subject.reason ?? subject.badge.description,
            dateLabel: subject.dateLabel,
            isRare,
          }}
        /> : null}

        {status === 'loading' ? (
          <View style={styles.statusRow}>
            <ActivityIndicator color={colors.primaryDark} />
            <Text style={styles.statusText}>{i18nT('achievements:components.achievements.ShareBadgeSheet.gotovim_kartochku_2d3809e6')}</Text>
          </View>
        ) : null}

        {status === 'error' ? (
          <View style={styles.statusRow}>
            <Feather name="alert-triangle" size={16} color={colors.warning ?? colors.textMuted} />
            <Text style={styles.statusText}>{i18nT('achievements:components.achievements.ShareBadgeSheet.ne_udalos_sozdat_kartochku_595af4a6')}</Text>
            <Pressable onPress={retry} accessibilityRole="button" accessibilityLabel={i18nT('achievements:components.achievements.ShareBadgeSheet.povtorit_d49cf974')}>
              <Text style={[styles.statusText, { color: colors.primaryText, fontWeight: '700' }]}>
                {i18nT('achievements:components.achievements.ShareBadgeSheet.povtorit_d49cf974')}</Text>
            </Pressable>
          </View>
        ) : null}

        <View style={styles.channels} pointerEvents={status === 'ready' ? 'auto' : 'none'}>
          {channels.map((ch) => (
            <Pressable
              key={ch.key}
              onPress={ch.onPress}
              disabled={status !== 'ready'}
              accessibilityState={{ disabled: status !== 'ready' }}
              style={({ pressed }) => [
                styles.channel,
                pressed && styles.channelPressed,
                status !== 'ready' && styles.channelDisabled,
              ]}
              accessibilityRole="button"
              accessibilityLabel={ch.label}
              testID={`share-channel-${ch.key}`}
            >
              <Feather name={ch.icon} size={18} color={ch.color} />
              <Text style={styles.channelText}>{ch.label}</Text>
            </Pressable>
          ))}
        </View>
      </ScrollView>
    </BottomSheet>
  );
}

const getStyles = (colors: ReturnType<typeof useThemedColors>) =>
  StyleSheet.create({
    body: { gap: DESIGN_TOKENS.spacing.md },
    statusRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      justifyContent: 'center',
    },
    statusText: {
      fontSize: DESIGN_TOKENS.typography.sizes.sm,
      color: colors.textMuted,
    },
    channels: {
      gap: DESIGN_TOKENS.spacing.sm,
    },
    channel: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: DESIGN_TOKENS.spacing.sm,
      paddingVertical: 12,
      paddingHorizontal: DESIGN_TOKENS.spacing.md,
      borderRadius: DESIGN_TOKENS.radii.md,
      backgroundColor: colors.backgroundSecondary,
      borderWidth: 1,
      borderColor: colors.borderLight,
      minHeight: Platform.OS === 'android' ? 48 : 44,
    },
    channelPressed: {
      backgroundColor: colors.backgroundTertiary,
    },
    channelDisabled: {
      opacity: 0.5,
    },
    channelText: {
      fontSize: DESIGN_TOKENS.typography.sizes.sm,
      fontWeight: '600',
      color: colors.text,
    },
  });

export default memo(ShareBadgeSheet);
