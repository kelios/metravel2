import { Platform } from 'react-native'

const STYLE_ID = 'slider-snap-override'

// Inject CSS class for disabling scroll-snap during programmatic scrolling (web only)
export function injectSliderSnapStyles() {
  if (Platform.OS !== 'web' || typeof document === 'undefined') return
  if (document.getElementById(STYLE_ID)) return
  const style = document.createElement('style')
  style.id = STYLE_ID
  style.textContent = '.slider-snap-disabled { scroll-snap-type: none !important; }'
  document.head.appendChild(style)
}
