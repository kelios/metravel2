import React from 'react'
import { StyleSheet, View } from 'react-native'
import { fireEvent, render } from '@testing-library/react-native'

import { createStyles } from '@/screens/tabs/PlacesScreen.styles'
import PlacesResultsHeader from '@/screens/tabs/PlacesResultsHeader'
import { getThemedColors } from '@/hooks/useTheme'

jest.mock('@/components/listTravel/CatalogEntryLinks', () => ({ __esModule: true, default: () => null }))

const colors = getThemedColors('light' as never)

type HeaderProps = React.ComponentProps<typeof PlacesResultsHeader>

const header = (overrides: Partial<HeaderProps> = {}) => (
  <PlacesResultsHeader
    styles={createStyles(colors as never, true, false)} colors={colors as never}
    title="Замки" titleLines={2} meta="479 мест" clearAction={null} onClearCategories={jest.fn()}
    sortMenu={<View testID="sort" />} compactRows={false} densityDisabled={false} onToggleDensity={jest.fn()}
    reserveMapLink mapHref="/places?view=map" {...overrides}
  />
)

describe('PlacesScreen results header', () => {
  it('gives the collection title the full row on every width (#5411)', async () => {
    const view = await render(header())
    for (const styles of [createStyles(colors as never, true, false), createStyles(colors as never, false, true)]) {
      await view.rerender(header({ styles }))
      expect(view.getByTestId('places-results-heading')).toHaveStyle({ flexGrow: 1, flexShrink: 1, flexBasis: 280, minWidth: 0 })
    }
  })

  // #4304: `viewHref` пропадает на время каждого запроса — каталог под ссылкой не двигается.
  it('keeps the map link row while the link itself is not ready', async () => {
    const view = await render(header({ mapHref: null }))
    expect(view.queryByTestId('places-show-results-on-map')).toBeNull()
    expect(StyleSheet.flatten(view.getByTestId('places-map-link-slot').props.style).minHeight).toBe(44)

    await view.rerender(header({ reserveMapLink: false, mapHref: null }))
    expect(view.queryByTestId('places-map-link-slot')).toBeNull()
  })

  it('names the view that the density button turns on', async () => {
    const onToggleDensity = jest.fn()
    const view = await render(header({ onToggleDensity }))
    const photos = view.getByTestId('places-density-toggle').props.accessibilityLabel
    await fireEvent.press(view.getByTestId('places-density-toggle'))
    expect(onToggleDensity).toHaveBeenCalledTimes(1)

    await view.rerender(header({ onToggleDensity, compactRows: true }))
    expect(view.getByTestId('places-density-toggle').props.accessibilityLabel).not.toBe(photos)
  })
})
