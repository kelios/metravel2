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
import {
  useMyAchievements,
  useOwnPeerAchievements,
} from '@/hooks/useAchievementsApi'
import { useAuthStore } from '@/stores/authStore'
import type { Badge } from '@/api/achievements'
import RankBar from '@/components/achievements/RankBar'
import BadgeMedal from '@/components/achievements/BadgeMedal'
import BadgeGalleryContent from '@/components/achievements/BadgeGalleryContent'
import AchievementsGalleryModal, {
  groupByCategory,
} from '@/components/achievements/AchievementsGalleryModal'
import BadgeDetailSheet from '@/components/achievements/BadgeDetailSheet'
import { deriveBadgeDetails } from '@/components/achievements/badgeDetailIndex'
import PeerBadgeReceivedRow from '@/components/achievements/PeerBadgeReceivedRow'
import SectionState from '@/components/achievements/SectionState'
import { translate as i18nT } from '@/i18n'


interface Props {
  /** bare — без внешней карточки и заголовка (контент для хаба наград). */
  bare?: boolean
  testID?: string
  style?: StyleProp<ViewStyle>
}

function AchievementsSection({ bare = false, testID, style }: Props) {
  const colors = useThemedColors()
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated)
  const { data, isFetching, isError, refetch, scopeId } = useMyAchievements()
  const ownerName = useAuthStore((s) => s.username)
  // peer-награды отдаёт user-эндпоинт (не /me/) — тянем по своему id (кэшируется).
  const { data: publicData } = useOwnPeerAchievements(data != null)
  const peerReceived = publicData?.peerReceived ?? []
  const [galleryScope, setGalleryScope] = useState<string | null>(null)
  const [selection, setSelection] = useState<{ id: number; scope: string } | null>(null)

  const styles = getStyles(colors)
  const groups = useMemo(() => (data ? groupByCategory(data) : []), [data])
  const detailByBadgeId = useMemo(() => deriveBadgeDetails(data), [data]);
  const detail = selection && selection.scope === scopeId ? detailByBadgeId.get(selection.id) ?? null : null
  const openDetail = (badge: Badge) => {
    if (detailByBadgeId.has(badge.id)) setSelection({ id: badge.id, scope: scopeId })
  }

  if (!isAuthenticated) return null

  const body = (
    <SectionState isFetching={isFetching} hasData={data != null} isError={isError} onRetry={() => { void refetch() }}>
      {data ? (
        <>
          <Text style={styles.subheading}>{i18nT('achievements:components.achievements.AchievementsSection.znachki_za_konkretnye_dostizheniya_0b7c6354')}</Text>
          <RankBar rank={data.rank} style={styles.rank} />

          {bare ? (
            <BadgeGalleryContent key={scopeId} groups={groups} onBadgePress={openDetail} />
          ) : data.earned.length > 0 ? (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.medalsRow}
            >
              {data.earned.map((ub) => (
                <BadgeMedal
                  key={ub.badge.id}
                  badge={ub.badge}
                  size={56}
                  earned
                  showLabel
                  onPress={() => setGalleryScope(scopeId)}
                />
              ))}
            </ScrollView>
          ) : (
            <Text style={styles.empty}>
              {i18nT('achievements:components.achievements.AchievementsSection.poka_net_znachkov_publikuyte_puteshestviya_i_6b10ba90')}</Text>
          )}

          {peerReceived.length > 0 ? (
            <PeerBadgeReceivedRow
              items={peerReceived}
              size={56}
              style={styles.peerRow}
            />
          ) : null}

          {bare ? (
            <BadgeDetailSheet
              visible={detail != null}
              onClose={() => setSelection(null)}
              detail={detail}
              ownerName={ownerName}
            />
          ) : (
            <AchievementsGalleryModal
              key={scopeId}
              visible={galleryScope === scopeId}
              onClose={() => setGalleryScope(null)}
              data={data}
              ownerName={ownerName}
            />
          )}
        </>
      ) : null}
    </SectionState>
  )

  if (bare) {
    return (
      <View style={[styles.bare, style]} testID={testID}>
        {body}
      </View>
    )
  }

  return (
    <View style={[styles.card, style]} testID={testID}>
      <View style={styles.headerRow}>
        <Text style={styles.heading}>{i18nT('achievements:components.achievements.AchievementsSection.dostizheniya_d1c14b18')}</Text>
        {data ? (
          <Pressable
            onPress={() => setGalleryScope(scopeId)}
            accessibilityRole="button"
            accessibilityLabel={i18nT('achievements:components.achievements.AchievementsSection.otkryt_vse_dostizheniya_53728d63')}
            style={styles.allBtn}
          >
            <Text style={styles.allBtnText}>{i18nT('achievements:components.achievements.AchievementsSection.vse_2a3f281e')}</Text>
            <Feather name="chevron-right" size={16} color={colors.primaryDark} />
          </Pressable>
        ) : null}
      </View>
      {body}
    </View>
  )
}

const getStyles = (colors: ReturnType<typeof useThemedColors>) =>
  StyleSheet.create({
    card: {
      backgroundColor: colors.surface,
      borderRadius: DESIGN_TOKENS.radii.lg,
      padding: DESIGN_TOKENS.spacing.sm,
      borderWidth: 1,
      borderColor: colors.borderLight,
      gap: DESIGN_TOKENS.spacing.xs,
    },
    bare: { gap: DESIGN_TOKENS.spacing.xs },
    headerRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    heading: {
      fontSize: DESIGN_TOKENS.typography.sizes.md,
      fontWeight: '800',
      color: colors.text,
    },
    allBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 2,
      minHeight: DESIGN_TOKENS.touchTarget.minHeight,
      paddingHorizontal: DESIGN_TOKENS.spacing.xs,
    },
    allBtnText: {
      fontSize: DESIGN_TOKENS.typography.sizes.sm,
      fontWeight: '700',
      color: colors.primaryText,
    },
    subheading: {
      fontSize: DESIGN_TOKENS.typography.sizes.xs,
      color: colors.textMuted,
      lineHeight: 16,
    },
    rank: { marginBottom: DESIGN_TOKENS.spacing.xxs },
    medalsRow: {
      gap: DESIGN_TOKENS.spacing.sm,
      paddingVertical: 2,
      paddingRight: 8,
    },
    peerRow: { marginTop: DESIGN_TOKENS.spacing.xxs },
    group: { gap: DESIGN_TOKENS.spacing.xs },
    groupTitle: {
      fontSize: DESIGN_TOKENS.typography.sizes.sm,
      fontWeight: '700',
      color: colors.text,
    },
    empty: {
      fontSize: DESIGN_TOKENS.typography.sizes.sm,
      color: colors.textMuted,
      lineHeight: 20,
    },
  })

export default memo(AchievementsSection)
