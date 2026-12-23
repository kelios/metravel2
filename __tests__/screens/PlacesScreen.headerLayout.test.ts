import { createStyles } from '@/screens/tabs/PlacesScreen.styles'
import { getThemedColors } from '@/hooks/useTheme'

const colors = getThemedColors('light' as never)

describe('PlacesScreen narrow header', () => {
  it('gives the collection title the full row on a compact width', () => {
    const compact = createStyles(colors as never, true, false)
    const wide = createStyles(colors as never, false, true)

    expect(compact.resultsHeader.flexWrap).toBe('wrap')
    expect(compact.resultsTitleBlock).toEqual(expect.objectContaining({ width: '100%' }))
    expect(compact.resultsTitleBlock).not.toEqual(expect.objectContaining({ minWidth: 0, flex: 1 }))
    expect(wide.resultsTitleBlock).toEqual(expect.objectContaining({ flex: 1, minWidth: 280 }))
    expect(wide.resultsTitleBlock.width).toBeUndefined()
  })
})
