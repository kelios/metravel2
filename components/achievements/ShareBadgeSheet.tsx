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
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import * as Share from './badgeNativeShare';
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
import Button from '@/components/ui/Button'
import { getCatalogMatchScopeKey, getNoCatalogMatchScope, subscribeCatalogMatchScope } from '@/utils/catalogMatchScope'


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
  const owner = useQueryOwner();
  const sessionKey = useSyncExternalStore(subscribeCatalogMatchScope, getCatalogMatchScopeKey, getNoCatalogMatchScope);
  const open = visible && subject !== null;
  const [opening, setOpening] = useState<{ sessionKey: string | null } | null>(null);
  useLayoutEffect(() => {
    if (!open) {
      if (opening) setOpening(null);
    } else if (!opening) {
      setOpening({ sessionKey });
    } else if (opening.sessionKey !== sessionKey) {
      // A selected private award belongs to the opening session. Don't
      // regenerate it under a new account/credential lifetime.
      onClose();
    }
  }, [open, opening, sessionKey, onClose]);

  if (!open || !subject || !owner || !sessionKey || opening?.sessionKey !== sessionKey) return null;
  const selectionKey = JSON.stringify([sessionKey, subject.achievementId, subject.slug, Boolean(subject.isRare)]);
  return <ShareBadgeSelection key={selectionKey} visible={visible} owner={owner} selectionKey={selectionKey}
    subject={subject} context={context} onClose={onClose} />;
}

function ShareBadgeSelection({ visible, owner, selectionKey, onClose, subject, context }: {
  visible: boolean; owner: string; selectionKey: string; onClose: () => void; subject: ShareBadgeSubject; context: NonNullable<Props['context']>
}) {
  const colors = useThemedColors();
  const styles = getStyles(colors);
  const lease = useCommittedSettingsOwnerScope(owner, selectionKey);
  const [state, setState] = useState<{ card: ShareCard | null; status: 'idle' | 'loading' | 'ready' | 'error' }>({
    card: null, status: 'idle',
  });
  const request = useRef<object | null>(null);
  const readyCard = useRef<ShareCard | null>(null);
  const closed = useRef(false);
  const openedLease = useRef<typeof lease | null>(null);
  useLayoutEffect(() => {
    closed.current = false;
    return () => { closed.current = true; request.current = null; readyCard.current = null; };
  }, [lease]);
  const close = useCallback(() => {
    // A native sheet may deliver a retained dismiss/swipe callback after a new
    // award or account lifetime has already opened. Only this live selection
    // may close the parent's shared sheet, and only once.
    if (closed.current || !lease.getScope()) return;
    closed.current = true;
    request.current = null;
    readyCard.current = null;
    setState({ card: null, status: 'idle' });
    onClose();
  }, [lease, onClose]);

  const { achievementId, slug } = subject;
  const isRare = Boolean(subject.isRare);
  const template = isRare ? 'rare' : 'default';

  const loadCard = useCallback(async () => {
    const scope = lease.getScope();
    if (closed.current || !scope || request.current || readyCard.current) return;
    const attempt = {};
    request.current = attempt;
    readyCard.current = null;
    setState({ card: null, status: 'loading' });
    const isCurrent = () => !closed.current && request.current === attempt && scope.isCurrent();
    const beforeFetch = () => {
      if (!isCurrent()) throw Object.assign(new Error('Share card selection changed'), { name: 'AbortError' });
      scope.beforeFetch();
    };
    try {
      const result = await createShareCard({ achievementId, template, utm: buildShareUtm('copy', slug) }, beforeFetch);
      if (!isCurrent()) return;
      const card = { ...result, publicUrl: result.publicUrl?.trim() || null, imageUrl: result.imageUrl.trim() };
      if (!card.publicUrl && !card.imageUrl) throw new Error('Empty share card');
      readyCard.current = card;
      setState({ card, status: 'ready' });
    } catch (error) {
      if (!isCurrent()) return;
      devWarn('[ShareBadgeSheet] create share card failed', error);
      setState({ card: null, status: 'error' });
    } finally {
      if (request.current === attempt) request.current = null;
    }
  }, [achievementId, slug, template, lease]);

  useEffect(() => {
    if (closed.current || !lease.getScope() || openedLease.current === lease) return;
    openedLease.current = lease;
    trackBadgeShareOpened({ achievementId, slug, isRare, context });
    void loadCard();
  }, [lease, loadCard, achievementId, slug, isRare, context]);

  const card = state.card;
  const isCurrentCard = useCallback(() => !!card && readyCard.current === card && !closed.current && !!lease.getScope(), [card, lease]);
  const status = state.status === 'ready' && !isCurrentCard() ? 'idle' : state.status;

  // Базовый URL для шаринга: public_url достижения (#383) или image_url как фолбэк.
  const linkFor = useCallback(
    (channel: ShareChannel): string => {
      if (!isCurrentCard()) return '';
      const base = card?.publicUrl || card?.imageUrl || '';
      return buildShareLink(base, { channel, slug: subject?.slug ?? '' });
    },
    [card, isCurrentCard, subject.slug],
  );

  const fireShared = useCallback(
    (channel: ShareChannel) => {
      if (!isCurrentCard()) return;
      trackBadgeShared({
        achievementId: subject.achievementId,
        slug: subject.slug,
        channel,
        template,
      });
    },
    [subject, template, isCurrentCard],
  );

  const handleCopy = useCallback(async () => {
    const link = linkFor('copy');
    if (!link) return;
    try {
      await Clipboard.setStringAsync(link);
      if (!isCurrentCard()) return;
      fireShared('copy');
      showToast({ type: 'success', text1: i18nT('achievements:components.achievements.ShareBadgeSheet.ssylka_skopirovana_1a73551f'), visibilityTime: 2000 });
    } catch (error) {
      if (!isCurrentCard()) return;
      devWarn('[ShareBadgeSheet] copy failed', error);
      showToast({ type: 'error', text1: i18nT('achievements:components.achievements.ShareBadgeSheet.ne_udalos_skopirovat_7fef3468'), visibilityTime: 2500 });
    }
  }, [linkFor, fireShared, isCurrentCard]);

  const handleTelegram = useCallback(async () => {
    const link = linkFor('telegram');
    if (!link) return;
    const url = `https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent(shareText(subject.badge.name))}`;
    const ok = await openExternalUrlInNewTab(url);
    if (ok && isCurrentCard()) {
      fireShared('telegram');
      trackShareCardClick({
        achievementId: subject.achievementId,
        slug: subject.slug,
        channel: 'telegram',
      });
    }
  }, [linkFor, subject, fireShared, isCurrentCard]);

  const handleFacebook = useCallback(async () => {
    const link = linkFor('facebook');
    if (!link) return;
    const url = `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(link)}`;
    const ok = await openExternalUrlInNewTab(url, {
      windowFeatures: 'width=600,height=500,noopener,noreferrer',
    });
    if (ok && isCurrentCard()) {
      fireShared('facebook');
      trackShareCardClick({
        achievementId: subject.achievementId,
        slug: subject.slug,
        channel: 'facebook',
      });
    }
  }, [linkFor, subject, fireShared, isCurrentCard]);

  const handleNativeShare = useCallback(async () => {
    const link = linkFor('native');
    if (!link) return;
    const message = `${shareText(subject.badge.name)} ${link}`;
    try {
      if (Platform.OS === 'web') {
        if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
          await navigator.share({ title: subject.badge.name, text: shareText(subject.badge.name), url: link });
          fireShared('native');
        }
        return;
      }
      await Share.share({ message, title: subject.badge.name });
      fireShared('native');
    } catch (error: any) {
      if (error?.name !== 'AbortError') {
        devWarn('[ShareBadgeSheet] native share failed', error);
      }
    }
  }, [linkFor, subject, fireShared]);

  const handleDownload = useCallback(() => {
    if (!card?.imageUrl || !isCurrentCard()) return;
    const ok = downloadUrlOnWeb(card.imageUrl, {
      filename: `metravel-${subject.slug || subject.achievementId}.png`,
    });
    if (ok) {
      fireShared('download');
      showToast({ type: 'success', text1: i18nT('achievements:components.achievements.ShareBadgeSheet.kartinka_sohranena_418e29df'), visibilityTime: 2000 });
    }
  }, [card, subject, fireShared, isCurrentCard]);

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

  if (Platform.OS === 'web' && (status !== 'ready' || card?.imageUrl)) {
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
      ownScroll
      visible={visible}
      onClose={close}
      title={i18nT('achievements:components.achievements.ShareBadgeSheet.podelitsya_dostizheniem_75a70bc0')}
      panelStyle={{ maxHeight: '90%' }}
      modalContent={<ModalToastHost visible={visible} />}
    >
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.body}>
        <ShareCardPreview
          testID="share-card-preview"
          subject={{
            badge: subject.badge,
            ownerName: subject.ownerName,
            reason: subject.reason ?? subject.badge.description,
            dateLabel: subject.dateLabel,
            isRare,
          }}
        />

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
            <Button
              variant="ghost"
              size="sm"
              label={i18nT('achievements:components.achievements.ShareBadgeSheet.povtorit_d49cf974')}
              style={styles.retry}
              onPress={() => { void loadCard(); }}
            />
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
    retry: { minHeight: Platform.OS === 'android' ? 48 : 44 },
    statusText: {
      flexShrink: 1,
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
