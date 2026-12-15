import type { ReactNode } from 'react'
import { Platform } from 'react-native'

import { DESIGN_TOKENS } from '@/constants/designSystem'
import { BELARUS_CATALOG_CHROME } from './belarusCatalogChrome'
import { BREAKPOINTS, CATALOG_CHROME_GEOMETRY, getCatalogViewportGeometry } from './travelCatalogGeometry'

const selector = '[data-testid="travel-catalog-intro-shell"]'
const {
  headerMinMobile, headerMinDesktop, rightColumnPaddingTop, toolbarHeight, listPaddingTop,
} = CATALOG_CHROME_GEOMETRY

// Desktop search keeps the field (40px) and the 52px action band on one line
// until their flex bases no longer fit. Below that content width the band wraps
// with a 12px row gap. The 76px header min-height already covers one 62px band,
// so the first frame has to reserve the extra 38px or the intro jumps (#belarus).
// The field needs 240px; actions, gaps and gutters take the remaining 730px.
const DESKTOP_SEARCH_ONE_ROW_MIN = 970
const WRAPPED_DESKTOP_SEARCH_EXTRA =
  DESIGN_TOKENS.spacing.xxs * 2 + 2 + 40 + DESIGN_TOKENS.spacing.sm + 52 - headerMinDesktop

function buildFirstFrameCss() {
  let css = `${selector}{flex:1;min-width:0;min-height:0;overflow:auto;box-sizing:border-box}`
  let previousGeometry = ''

  for (let width = 0; width <= BREAKPOINTS.XXL; width += 1) {
    const { sidebarWidth, sidebarGap, contentPadding, effectiveWidth, isCardsSingleColumn } = getCatalogViewportGeometry({ width })
    const headerHeight = isCardsSingleColumn ? headerMinMobile : headerMinDesktop
    const toolbarSpace = sidebarWidth ? rightColumnPaddingTop : toolbarHeight + DESIGN_TOKENS.spacing.xxs
    const wrappedSearchExtra = sidebarWidth && effectiveWidth < DESKTOP_SEARCH_ONE_ROW_MIN
      ? WRAPPED_DESKTOP_SEARCH_EXTRA
      : 0
    // RightColumn renders the intro directly in FlashList's padded content (#3918).
    const geometry = `margin-inline-start:${sidebarWidth + sidebarGap}px;padding:${headerHeight + toolbarSpace + listPaddingTop + wrappedSearchExtra}px ${contentPadding}px 0`
    if (geometry === previousGeometry) continue

    const rule = `${selector}{${geometry}}`
    css += width ? `@media(min-width:${width}px){${rule}}` : rule
    previousGeometry = geometry
  }

  for (const { query, height } of Object.values(BELARUS_CATALOG_CHROME)) {
    css += `@media${query}{${selector}{padding-top:${height + listPaddingTop}px}}`
  }
  return css
}

const firstFrameCss = Platform.OS === 'web' ? buildFirstFrameCss() : ''

export default function CatalogIntroShell({ children }: { children: ReactNode }) {
  return (
    <div data-testid="travel-catalog-intro-shell">
      <style>{firstFrameCss}</style>
      {children}
    </div>
  )
}
