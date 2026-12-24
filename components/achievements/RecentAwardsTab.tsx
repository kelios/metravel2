import { memo, useMemo, useState } from 'react'
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native'
import Feather from '@expo/vector-icons/Feather'

import { DESIGN_TOKENS } from '@/constants/designSystem'
import { useThemedColors } from '@/hooks/useTheme'
import { useMyAchievements } from '@/hooks/useAchievementsApi'
import { useAuthStore } from '@/stores/authStore'
import type { MyAchievements, UserBadge } from '@/api/achievements'
import BadgeMedal from '@/components/achievements/BadgeMedal'
import BadgeDetailSheet, {
  type BadgeDetail,
} from '@/components/achievements/BadgeDetailSheet'
import AchievementsGalleryModal from '@/components/achievements/AchievementsGalleryModal'
import SectionState from '@/components/achievements/SectionState'
import { formatRelativeTime } from '@/utils/relativeTime'
import { translate as i18nT } from '@/i18n'


interface Props {
  testID?: string
  style?: StyleProp<ViewStyle>
}

const FALLBACK_LIMIT = 8

/** Лента из recentlyEarned; если BE её не отдал — последние earned по дате. */
const pickRecent = (data: MyAchievements): UserBadge[] => {
  if (data.recentlyEarned.length > 0) return data.recentlyEarned
  return [...data.earned]
    .sort((a, b) => Date.parse(b.earnedAt) - Date.parse(a.earnedAt))
    .slice(0, FALLBACK_LIMIT)
}

function RecentAwardsTab({ testID, style }: Props) {
  const colors = useThemedColors()
  const styles = useMemo(() => getStyles(colors), [colors])
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated)
  const ownerName = useAuthStore((s) => s.username)
  const { data, isFetching, isError, refetch, scopeId } = useMyAchievements()
  const [selection, setSelection] = useState<{ id: number; scope: string } | null>(null)
  const [galleryScope, setGalleryScope] = useState<string | null>(null)

  const items = useMemo(() => (data ? pickRecent(data) : []), [data])
  const selectedBadge = selection && selection.scope === scopeId ? items.find(item => item.id === selection.id) : undefined
  const detail: BadgeDetail | null = selectedBadge ? {
    badge: selectedBadge.badge,
    earned: true,
    userBadgeId: selectedBadge.id,
    earnedAt: selectedBadge.earnedAt,
  } : null

  if (!isAuthenticated) {
    return (
      <Text style={styles.empty}>
        {i18nT('achievements:components.achievements.RecentAwardsTab.voydite_chtoby_videt_svoi_nagrady_2bcf41f0')}</Text>
    )
  }

  return (
    <View style={[styles.wrap, style]} testID={testID}>
      {data && items.length > 0 ? (
        <View style={styles.headerRow}>
          <Pressable
            onPress={() => setGalleryScope(scopeId)}
            accessibilityRole="button"
            accessibilityLabel={i18nT('achievements:components.achievements.RecentAwardsTab.kak_eto_dostignuto_bbed3005')}
            style={styles.howBtn}
            testID="recent-awards-how"
          >
            <Feather name="help-circle" size={14} color={colors.primaryDark} />
            <Text style={styles.howText}>{i18nT('achievements:components.achievements.RecentAwardsTab.kak_eto_dostignuto_bbed3005')}</Text>
          </Pressable>
        </View>
      ) : null}

      <SectionState
        isFetching={isFetching}
        hasData={data != null}
        isError={isError}
        onRetry={() => { void refetch() }}
      >
        {data && items.length > 0 ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.row}
          >
            {items.map((ub) => {
              const at = Date.parse(ub.earnedAt)
              const when = Number.isFinite(at) ? formatRelativeTime(at) : ''
              return (
                <Pressable
                  key={ub.id}
                  onPress={() => setSelection({ id: ub.id, scope: scopeId })}
                  accessibilityRole="button"
                  accessibilityLabel={`${ub.badge.name}${when ? `, ${when}` : ''}`}
                  testID={`recent-award-${ub.badge.id}`}
                  style={styles.item}
                >
                  <BadgeMedal badge={ub.badge} size={56} earned showLabel />
                  {when ? <Text style={styles.when}>{when}</Text> : null}
                </Pressable>
              )
            })}
          </ScrollView>
        ) : (
          <Text style={styles.empty}>{i18nT('achievements:components.achievements.RecentAwardsTab.poka_net_novyh_nagrad_vse_vperedi_81d5c9a4')}</Text>
        )}
      </SectionState>

      <BadgeDetailSheet
        visible={detail != null}
        onClose={() => setSelection(null)}
        detail={detail}
        ownerName={ownerName}
      />

      {data ? (
        <AchievementsGalleryModal
          visible={galleryScope === scopeId}
          onClose={() => setGalleryScope(null)}
          data={data}
          ownerName={ownerName}
        />
      ) : null}
    </View>
  )
}

const getStyles = (colors: ReturnType<typeof useThemedColors>) =>
  StyleSheet.create({
    wrap: { gap: DESIGN_TOKENS.spacing.xs },
    headerRow: { flexDirection: 'row', justifyContent: 'flex-end' },
    howBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      minHeight: DESIGN_TOKENS.touchTarget.minHeight,
      paddingHorizontal: DESIGN_TOKENS.spacing.xs,
    },
    howText: {
      fontSize: DESIGN_TOKENS.typography.sizes.sm,
      fontWeight: '700',
      color: colors.primaryText,
    },
    row: {
      gap: DESIGN_TOKENS.spacing.sm,
      paddingVertical: 2,
      paddingRight: 8,
    },
    item: { alignItems: 'center' },
    when: {
      marginTop: 2,
      fontSize: DESIGN_TOKENS.typography.sizes.xs,
      color: colors.textMuted,
      textAlign: 'center',
      maxWidth: 64,
    },
    empty: {
      fontSize: DESIGN_TOKENS.typography.sizes.sm,
      color: colors.textMuted,
      lineHeight: 20,
      paddingVertical: DESIGN_TOKENS.spacing.sm,
    },
  })

export default memo(RecentAwardsTab)
