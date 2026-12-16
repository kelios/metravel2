import { Platform, View } from 'react-native'

import Svg, { Circle, Path } from '@/components/layout/navigationIconSvg'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import { translate as i18nT } from '@/i18n'
import { travelCompanionKinds } from '@/utils/travelCompanions'

type Badge = { kind: 'dog' | 'child'; label: string }

export function travelCompanionBadges(companions: unknown): Badge[] {
  const { dog, child } = travelCompanionKinds(companions)
  const badges: Badge[] = []
  if (dog) badges.push({ kind: 'dog', label: i18nT('travel:companions.withDog') })
  if (child) badges.push({ kind: 'child', label: i18nT('travel:companions.withChild') })
  return badges
}

export function withCompanionLabels(label: string, badges: Badge[]) {
  return badges.length ? [label, ...badges.map(badge => badge.label)].join('. ') : label
}

export function companionCardProps(title: string, companions: unknown, color: string) {
  const badges = travelCompanionBadges(companions)
  if (!badges.length) return {}
  return {
    accessibilityLabel: companionCardLabel(title, badges),
    metaEndSlot: <TravelCompanionBadges badges={badges} color={color} />,
  }
}

export function companionCardLabel(title: string, badges: Badge[]) {
  return withCompanionLabels(i18nT('shared:components.ui.UnifiedTravelCard.otkryt_marshrut_value1_12fea2fb', { value1: title }), badges)
}

function CompanionIcon({ kind, color }: { kind: Badge['kind']; color: string }) {
  return (
    <Svg width={18} height={18} viewBox="0 0 24 24" color={color} fill="none"
      stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"
      focusable={false} aria-hidden>
      {kind === 'dog' ? (
        <>
          <Circle cx={4} cy={10} r={2} />
          <Circle cx={9} cy={5} r={2} />
          <Circle cx={15} cy={5} r={2} />
          <Circle cx={20} cy={10} r={2} />
          <Path d="M5 18c0-2 2-3 3-5 1-1.6 2-3 4-3s3 1.4 4 3c1 2 3 3 3 5a3 3 0 0 1-3 3c-1.5 0-2.5-1-4-1s-2.5 1-4 1a3 3 0 0 1-3-3Z" />
        </>
      ) : (
        <>
          <Path d="M4 10a8.3 8.3 0 0 1 16 0 2.5 2.5 0 0 1 0 5 8.3 8.3 0 0 1-16 0 2.5 2.5 0 0 1 0-5Z" />
          <Path d="M12 4c-3 0-3 4 0 4 1 0 1.5-.5 1.5-1M9 12h.01M15 12h.01M10 16q2 2 4 0" />
        </>
      )}
    </Svg>
  )
}

export default function TravelCompanionBadges({ badges, color }: { badges: Badge[]; color: string }) {
  if (!badges.length) return null
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: DESIGN_TOKENS.spacing.xs }}>
      {badges.map(({ kind, label }) => Platform.OS === 'web' ? (
        <span key={kind} role="img" aria-label={label} title={label} data-testid={`travel-companion-${kind}`} style={{ display: 'flex' }}>
          <CompanionIcon kind={kind} color={color} />
        </span>
      ) : (
        <View key={kind} accessible accessibilityRole="image" accessibilityLabel={label} testID={`travel-companion-${kind}`}>
          <CompanionIcon kind={kind} color={color} />
        </View>
      ))}
    </View>
  )
}
