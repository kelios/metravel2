import type { TravelHeroStickyNavNativeProps } from './TravelHeroStickyNavNative.types'

// The shell never mounts the native ScrollView sticky child on web. Keeping
// this platform entry free of runtime imports leaves the real web CSS-sticky
// navigation in TravelHeroExtras instead of drawing it into the eager graph.
export default function TravelHeroStickyNavNative(_props: TravelHeroStickyNavNativeProps) {
  return null
}
