import { useMemo } from 'react'
import { Platform } from 'react-native'

import type { TravelSectionLink } from '@/components/travel/sectionLinks'

const HERO_QUICK_JUMP_KEYS = [
  'points',
  'comments',
  'video',
] as const

export function getActiveHeroQuickJumpKey(
  quickJumpLinks: TravelSectionLink[],
  activeSection?: string | null,
  fallbackToFirst = true,
): string | undefined {
  return quickJumpLinks.find((link) => link.key === activeSection)?.key
    ?? (fallbackToFirst ? quickJumpLinks[0]?.key : undefined)
}

export function useTravelHeroExtrasModel(sectionLinks: TravelSectionLink[]) {
  const showQuickJumps = true

  const quickJumpLinks = useMemo(() => {
    const linksByKey = new Map(sectionLinks.map((link) => [link.key, link]))
    const leadingKeys = Platform.OS === 'web' ? ['description', 'map'] : ['map', 'description']
    return [...leadingKeys, ...HERO_QUICK_JUMP_KEYS]
      .map((key) => linksByKey.get(key))
      .filter((link): link is TravelSectionLink => link !== undefined)
  }, [sectionLinks])

  return {
    quickJumpLinks,
    showQuickJumps,
  }
}
