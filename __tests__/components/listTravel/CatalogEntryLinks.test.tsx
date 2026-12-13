import React from 'react'
import { render } from '@testing-library/react-native'
import { Platform } from 'react-native'

import CatalogEntryLinks from '@/components/listTravel/CatalogEntryLinks'

jest.mock('@/components/ui/LinkPressable', () => {
  const { View } = jest.requireActual('react-native')
  return {
    __esModule: true,
    default: ({ children, ...props }: React.PropsWithChildren<Record<string, unknown>>) =>
      <View {...props}>{children}</View>,
  }
})

describe('CatalogEntryLinks', () => {
  const nativePlatform = Platform.OS

  afterEach(() => {
    ;(Platform as { OS: string }).OS = nativePlatform
  })

  it.each([
    ['routes', ['places', 'map', 'poland']],
    ['belarus', ['routes', 'places', 'map', 'poland']],
    ['places', ['routes', 'map', 'poland']],
    ['map', ['routes', 'places', 'poland']],
  ] as const)('shows other catalogs and the existing Poland route from %s', async (current, targets) => {
    ;(Platform as { OS: string }).OS = 'web'
    const { getByTestId, queryByTestId } = await render(<CatalogEntryLinks current={current} />)

    for (const target of targets) {
      expect(getByTestId(`catalog-entry-${target}`)).toBeTruthy()
    }
    expect(queryByTestId(`catalog-entry-${current}`)).toBeNull()
    expect(getByTestId('catalog-entry-poland').props.href).toBe('/search?countries=25')
  })

  it('keeps the same catalog links in the adaptive variant and marks them for the first-frame rule', async () => {
    ;(Platform as { OS: string }).OS = 'web'
    const { getByTestId } = await render(<CatalogEntryLinks current="belarus" variant="adaptive" />)

    for (const target of ['routes', 'places', 'map', 'poland']) {
      expect(getByTestId(`catalog-entry-${target}`).props.dataSet).toEqual({ bpLayout: 'catalogEntryLinks-link' })
    }
    expect(getByTestId('catalog-entry-links').props.dataSet).toEqual({ bpLayout: 'catalogEntryLinks-group' })
    expect(getByTestId('catalog-entry-poland').props.href).toBe('/search?countries=25')
  })

  it('only adds the catalog links to the web surfaces', async () => {
    ;(Platform as { OS: string }).OS = 'ios'
    const { queryByTestId } = await render(<CatalogEntryLinks current="routes" />)
    expect(queryByTestId('catalog-entry-links')).toBeNull()
  })
})
