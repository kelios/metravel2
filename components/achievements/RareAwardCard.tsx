import { memo, useMemo, useState } from 'react';
import {
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import Feather from '@expo/vector-icons/Feather';

import { DESIGN_TOKENS } from '@/constants/designSystem';
import { useThemedColors } from '@/hooks/useTheme';
import { rareAwardToBadge, type RareAward } from '@/api/achievements';
import BadgeMedal from '@/components/achievements/BadgeMedal';
import ShareBadgeSheet from '@/components/achievements/ShareBadgeSheet';
import { formatDate as formatLocalizedDate, translate as i18nT } from '@/i18n'


interface Props {
  award: RareAward;
  /** Ник владельца для подписи на share-карточке. */
  ownerName?: string;
  /** Скрыть кнопку «Поделиться» (напр. на публичном профиле другого автора). */
  shareable?: boolean;
  /** Full reason disclosure only in the authenticated owner section. */
  expandReason?: boolean;
  testID?: string;
  style?: StyleProp<ViewStyle>;
}

const formatDate = (iso: string): string => {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return formatLocalizedDate(d, {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
};

function RareAwardCard({ award, ownerName, shareable = true, expandReason = false, testID, style }: Props) {
  const colors = useThemedColors();
  const badge = useMemo(() => rareAwardToBadge(award), [award]);
  const styles = getStyles(colors);
  const date = formatDate(award.grantedAt);
  const [shareOpen, setShareOpen] = useState(false);
  const [reasonExpanded, setReasonExpanded] = useState(false);

  return (
    <View style={[styles.card, style]} testID={testID}>
      <BadgeMedal badge={badge} size={56} earned />
      <View style={styles.body}>
        <Text style={styles.title} numberOfLines={2}>
          {award.title}
        </Text>
        {award.reason ? (
          <Text style={styles.reason} numberOfLines={expandReason && reasonExpanded ? undefined : 3}>
            {award.reason}
          </Text>
        ) : null}
        {expandReason && award.reason ? <Pressable accessibilityRole="button" accessibilityState={{ expanded: reasonExpanded }}
          testID={`rare-award-reason-${award.id}`} onPress={() => setReasonExpanded(value => !value)} style={styles.reasonAction}>
          <Text style={{ color: colors.primaryDark }}>{reasonExpanded
            ? i18nT('achievements:rareAward.collapseReason') : i18nT('achievements:rareAward.expandReason')}</Text>
        </Pressable> : null}
        <View style={styles.metaRow}>
          {date ? <Text style={styles.meta}>{date}</Text> : null}
          {award.grantedByProfile?.name ? (
            <Text style={styles.meta} numberOfLines={1}>
              · {award.grantedByProfile.name}
            </Text>
          ) : null}
        </View>
      </View>

      {shareable ? (
        <Pressable
          style={styles.shareBtn}
          onPress={() => setShareOpen(true)}
          accessibilityRole="button"
          accessibilityLabel={i18nT('achievements:components.achievements.RareAwardCard.podelitsya_nagradoy_value1_1321d317', { value1: award.title })}
          testID={testID ? `${testID}-share` : undefined}
        >
          <Feather name="share-2" size={16} color={colors.primaryDark} />
        </Pressable>
      ) : null}

      <ShareBadgeSheet
        visible={shareOpen}
        onClose={() => setShareOpen(false)}
        context="card"
        subject={{
          achievementId: award.id,
          slug: award.slug,
          badge,
          ownerName,
          reason: award.reason,
          dateLabel: date,
          isRare: true,
        }}
      />
    </View>
  );
}

const getStyles = (colors: ReturnType<typeof useThemedColors>) =>
  StyleSheet.create({
    card: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: DESIGN_TOKENS.spacing.md,
      padding: DESIGN_TOKENS.spacing.md,
      borderRadius: DESIGN_TOKENS.radii.lg,
      borderWidth: 1,
      borderColor: colors.borderLight,
      backgroundColor: colors.surfaceMuted,
    },
    body: { flex: 1, minWidth: 0, gap: 2 },
    title: {
      fontSize: DESIGN_TOKENS.typography.sizes.sm,
      fontWeight: '800',
      color: colors.text,
    },
    reason: {
      fontSize: DESIGN_TOKENS.typography.sizes.xs,
      color: colors.textMuted,
      lineHeight: 18,
    },
    reasonAction: { minHeight: Platform.OS === 'android' ? 48 : DESIGN_TOKENS.touchTarget.minHeight, justifyContent: 'center', alignSelf: 'flex-start' },
    metaRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 2 },
    meta: {
      fontSize: DESIGN_TOKENS.typography.sizes.xs,
      color: colors.textMuted,
      fontWeight: '600',
    },
    shareBtn: {
      width: DESIGN_TOKENS.touchTarget.minWidth,
      height: DESIGN_TOKENS.touchTarget.minHeight,
      borderRadius: 999,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.background,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
  });

export default memo(RareAwardCard);
