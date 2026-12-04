import type { ReactNode } from 'react'
import { Platform } from 'react-native'

import { DESIGN_TOKENS } from '@/constants/designSystem'
import { BREAKPOINTS, CATALOG_CHROME_GEOMETRY, getCatalogViewportGeometry } from './travelCatalogGeometry'

const selector = '[data-testid="travel-catalog-intro-shell"]'
const {
  headerMinMobile, headerMinDesktop, rightColumnPaddingTop, toolbarHeight, listPaddingTop,
} = CATALOG_CHROME_GEOMETRY

function buildFirstFrameCss() {
  let css = `${selector}{flex:1;min-width:0;min-height:0;overflow:auto;box-sizing:border-box}`
  let previousGeometry = ''

  for (let width = 0; width <= BREAKPOINTS.XXL; width += 1) {
    const { sidebarWidth, sidebarGap, contentPadding, isCardsSingleColumn } = getCatalogViewportGeometry({ width })
    const headerHeight = isCardsSingleColumn ? headerMinMobile : headerMinDesktop
    const toolbarSpace = sidebarWidth ? rightColumnPaddingTop : toolbarHeight + DESIGN_TOKENS.spacing.xxs
    // FlashList and its intro wrapper both apply the catalog's content padding.
    const geometry = `margin-inline-start:${sidebarWidth + sidebarGap}px;padding:${headerHeight + toolbarSpace + listPaddingTop}px ${contentPadding * 2}px 0`
    if (geometry === previousGeometry) continue

    const rule = `${selector}{${geometry}}`
    css += width ? `@media(min-width:${width}px){${rule}}` : rule
    previousGeometry = geometry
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
