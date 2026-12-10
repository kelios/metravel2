import fs from 'node:fs'
import path from 'node:path'
import { parse } from 'postcss'
import { render } from '@testing-library/react-native'
import { StyleSheet } from 'react-native'

import ChristmasLogoDecoration, { CHRISTMAS_LOGO_TREE_SLOT } from '@/components/layout/ChristmasLogoDecoration'

let mockSeason: string | null = 'christmas'
jest.mock('@/hooks/useTheme', () => ({ useTheme: () => ({ activeSeasonalTheme: mockSeason }) }))
jest.mock('@/components/ui/ImageCardMedia', () => {
  const React = require('react')
  const { View } = require('react-native')
  return (props: Record<string, unknown>) => React.createElement(View, { ...props, testID: 'christmas-decoration-media' })
})

describe('Christmas brand decoration', () => {
  afterEach(() => { mockSeason = 'christmas' })

  it('adds non-interactive decorative marks only for the Christmas season', async () => {
    const screen = await render(<ChristmasLogoDecoration variant="hat" />)
    const hat = screen.getByTestId('christmas-logo-hat', { includeHiddenElements: true })
    expect(StyleSheet.flatten(hat.props.style).display).not.toBe('none')
    expect(hat.props.pointerEvents).toBe('none')
    expect(hat.props.accessible).toBe(false)
    expect(hat.props.accessibilityElementsHidden).toBe(true)
  })

  it.each([null, 'spring', 'halloween'])('hides both marks when the active season is %s', async (season) => {
    mockSeason = season
    const screen = await render(<><ChristmasLogoDecoration variant="hat" /><ChristmasLogoDecoration variant="tree" /></>)
    for (const variant of ['hat', 'tree']) {
      const mark = screen.getByTestId(`christmas-logo-${variant}`, { includeHiddenElements: true })
      expect(StyleSheet.flatten(mark.props.style).display).toBe('none')
    }
  })

  it.each(['hat', 'tree'] as const)('keeps %s transparent and sizes it from its decoration frame', async (variant) => {
    const screen = await render(<ChristmasLogoDecoration variant={variant} />)
    const media = screen.getByTestId('christmas-decoration-media', { includeHiddenElements: true })
    expect(media.props.placeholderColor).toBe('#00000000')
    expect(media.props.width).toBeUndefined()
    expect(media.props.height).toBeUndefined()
    expect(StyleSheet.flatten(media.props.style)).toMatchObject({ width: '100%', height: '100%', backgroundColor: 'transparent' })
  })

  // #3851: ёлка монтируется после гидратации; её место держит рамка логотипа уже
  // в статическом кадре, иначе слово MeTravel уезжает на ширину ёлки (x 64 → 90).
  it('reserves the tree slot in the static frame so the wordmark keeps its position', async () => {
    const stylesheet = parse(fs.readFileSync(path.join(process.cwd(), 'app/global.css'), 'utf8'))
    const declaration = (selector: string, prop: string) => {
      const values: string[] = []
      stylesheet.walkRules((rule) => {
        if (rule.selector !== selector || rule.parent?.type !== 'root') return
        rule.walkDecls(prop, (decl) => { values.push(`${decl.value}${decl.important ? ' !important' : ''}`) })
      })
      return values
    }
    const { width, gap } = CHRISTMAS_LOGO_TREE_SLOT
    expect(declaration('html[data-season="christmas"] [data-header-logo-frame]', 'margin-right'))
      .toEqual([`${width + gap}px !important`])
    expect(declaration('html[data-season="christmas"] [data-christmas-logo-decoration="tree"]', 'margin-left'))
      .toEqual([`-${width}px !important`])

    const screen = await render(<ChristmasLogoDecoration variant="tree" />)
    const tree = screen.getByTestId('christmas-logo-tree', { includeHiddenElements: true })
    // Ёлка = поле + ширина: ровно столько, сколько зарезервировала рамка.
    expect(StyleSheet.flatten(tree.props.style)).toMatchObject({ width, marginLeft: gap, flexShrink: 0 })
  })
})
