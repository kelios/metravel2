import React from 'react'
import { act, render, waitFor } from '@testing-library/react-native'
import { Platform } from 'react-native'

import { normalizeFilterCountries } from '@/api/filterDictionaries'
import { fetchFiltersCountryOptimized } from '@/api/miscOptimized'
import { queryKeys } from '@/api/queryKeys'
import { buildTravelFilterGroups } from '@/components/listTravel/utils/filterGroups'
import { createQueryWrapper } from '../../helpers/testQueryClient'
import CatalogEntryLinks from '@/components/listTravel/CatalogEntryLinks'

jest.mock('@/api/miscOptimized', () => ({ fetchFiltersCountryOptimized: jest.fn() }))
jest.mock('@/i18n/useLocaleRevision', () => ({ useLocaleRevision: () => 'ru' }))
const countries = normalizeFilterCountries([
  { country_id: 25, title_ru: 'Беларусь', country_code: 'BY' },
  { country_id: 739, title_ru: 'Польша', country_code: ' pl ' },
])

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

  const catalog = async (component: React.ReactElement, rows = countries) => {
    const { Wrapper, queryClient } = createQueryWrapper()
    queryClient.setQueryData(queryKeys.filterOptions('ru'), { countries: rows })
    queryClient.setQueryData(queryKeys.countriesForSearch(), countries)
    return { ...await render(component, { wrapper: Wrapper }), queryClient }
  }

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
    const { getByTestId, queryByTestId } = await catalog(<CatalogEntryLinks current={current} />)

    for (const target of targets) {
      expect(getByTestId(`catalog-entry-${target}`)).toBeTruthy()
    }
    expect(queryByTestId(`catalog-entry-${current}`)).toBeNull()
    const options = buildTravelFilterGroups({ options: { countries } }).find(group => group.key === 'countries')!.options
    const manual = options.find(row => row.name === 'Польша')!
    expect(manual.id).toBe('739')
    expect(getByTestId('catalog-entry-poland').props.href).toBe(`/search?countries=${manual.id}`)
  })

  it('keeps the same catalog links in the adaptive variant and marks them for the first-frame rule', async () => {
    ;(Platform as { OS: string }).OS = 'web'
    const { getByTestId } = await catalog(<CatalogEntryLinks current="belarus" variant="adaptive" />)

    for (const target of ['routes', 'places', 'map', 'poland']) {
      expect(getByTestId(`catalog-entry-${target}`).props.dataSet).toEqual({ bpLayout: 'catalogEntryLinks-link' })
    }
    expect(getByTestId('catalog-entry-links').props.dataSet).toEqual({ bpLayout: 'catalogEntryLinks-group' })
    expect(getByTestId('catalog-entry-poland').props.href).toBe('/search?countries=739')
  })

  it('wraps the inline catalog links instead of clipping the Poland route at 320', async () => {
    ;(Platform as { OS: string }).OS = 'web'
    const { getByTestId } = await catalog(<CatalogEntryLinks current="places" variant="inline" />)
    const group = getByTestId('catalog-entry-links')
    const poland = getByTestId('catalog-entry-poland')
    const { StyleSheet } = jest.requireActual('react-native')

    expect(StyleSheet.flatten(group.props.style)).toEqual(expect.objectContaining({
      flexWrap: 'wrap',
      maxWidth: '100%',
    }))
    expect(StyleSheet.flatten(poland.props.style)).toEqual(expect.objectContaining({
      flexShrink: 0,
      maxWidth: '100%',
    }))
    expect(poland.props.href).toBe('/search?countries=739')
  })

  it.each([
    { rows: [] }, { rows: [countries[0]] },
    { rows: [{ country_id: 739, title_ru: 'Польша' }] },
    { rows: [countries[1], { ...countries[1], country_id: 740 }] },
    { rows: [countries[1], { ...countries[0], country_id: 739 }] },
    { rows: [{ ...countries[1], country_id: 0 }] },
  ])('does not use a stale cached PL for a missing or ambiguous identity: %j', async ({ rows }) => {
    Platform.OS = 'web'
    const { queryByTestId, getByTestId } = await catalog(<CatalogEntryLinks current="routes" />, rows)
    expect(queryByTestId('catalog-entry-poland')).toBeNull()
    expect(getByTestId('catalog-entry-places').props.href).toBe('/places')
  })

  it('updates the destination with the manual filter and removes it when PL disappears', async () => {
    Platform.OS = 'web'
    const { getByTestId, queryByTestId, queryClient } = await catalog(<CatalogEntryLinks current="map" />)
    const update = (rows: typeof countries) => act(async () => {
      queryClient.setQueryData(queryKeys.filterOptions('ru'), { countries: rows })
    })
    await update([{ ...countries[1], country_id: 814 }])
    expect(getByTestId('catalog-entry-poland').props.href).toBe('/search?countries=814')
    await update([])
    expect(queryByTestId('catalog-entry-poland')).toBeNull()
  })

  it('requests only search countries on cold Russian places and map surfaces', async () => {
    Platform.OS = 'web'
    const { Wrapper } = createQueryWrapper()
    jest.mocked(fetchFiltersCountryOptimized).mockResolvedValue(countries)
    const view = await render(<><CatalogEntryLinks current="places" /><CatalogEntryLinks current="map" /></>, { wrapper: Wrapper })
    await waitFor(() => expect(view.getAllByTestId('catalog-entry-poland')).toHaveLength(2))
    expect(fetchFiltersCountryOptimized).toHaveBeenCalledTimes(1)
    expect(view.getAllByTestId('catalog-entry-poland').every(link => link.props.href === '/search?countries=739')).toBe(true)
  })

  it('only adds the catalog links to the web surfaces', async () => {
    ;(Platform as { OS: string }).OS = 'ios'
    const { queryByTestId } = await render(<CatalogEntryLinks current="routes" />)
    expect(queryByTestId('catalog-entry-links')).toBeNull()
  })
})
