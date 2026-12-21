import type { TravelSectionLink } from '@/components/travel/sectionLinks'

export type TravelHeroStickyNavNativeProps = {
  sectionLinks: TravelSectionLink[]
  onQuickJump: (key: string) => void
  contentHorizontalPadding: number
  activeKey?: string
}
