import React from 'react'
import { Text } from 'react-native'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, waitFor } from '@testing-library/react-native'
import type { SupportedLocale } from '@/i18n/config'
import { fetchFiltersCountryOptimized, fetchAllFiltersOptimized } from '@/api/miscOptimized'
import { queryKeys } from '@/api/queryKeys'
import { HomeCountryDictionaryLoader } from '@/components/home/HomeCountryDictionaryLoader'
import { useCatalogCountryDictionary } from '@/components/listTravel/useCatalogCountryDictionary'
import { localizeCountryNameList } from '@/utils/countryDisplayName'

let mockLocale: SupportedLocale = 'en'
jest.mock('@/i18n/useLocaleRevision', () => ({ useLocaleRevision: () => mockLocale }))
jest.mock('@/api/miscOptimized', () => ({ fetchFiltersCountryOptimized: jest.fn(), fetchAllFiltersOptimized: jest.fn() }))
const fetchCountries = jest.mocked(fetchFiltersCountryOptimized)
const rows = [{ country_id: 3, title_ru: 'Беларусь', country_code: 'BY' },
  { country_id: 160, title_ru: 'Польша', country_code: 'PL' }]

function CardMetadata() {
  const { countries, locale } = useCatalogCountryDictionary()
  return <><Text>Исходный заголовок маршрута</Text><Text>{localizeCountryNameList('Беларусь, Польша', countries, locale)}</Text></>
}

describe('#4623 direct home dictionary ownership', () => {
  beforeEach(() => {
    mockLocale = 'en'
    jest.clearAllMocks()
    fetchCountries.mockResolvedValue(rows)
  })

  it('updates already mounted cards after one shared country-only request, not the catalog', async () => {
    const client = new QueryClient()
    const tree = () => <QueryClientProvider client={client}>
      <HomeCountryDictionaryLoader /><HomeCountryDictionaryLoader /><CardMetadata />
    </QueryClientProvider>
    const view = await render(tree())
    try {
      await waitFor(() => expect(view.getByText('Belarus, Poland')).toBeTruthy())
      expect(view.getByText('Исходный заголовок маршрута')).toBeTruthy()
      expect(fetchCountries).toHaveBeenCalledTimes(1)
      expect(fetchAllFiltersOptimized).not.toHaveBeenCalled()
      expect(client.getQueryData(queryKeys.filterOptions('en'))).toBeUndefined()
      mockLocale = 'pl'
      await view.rerender(tree())
      await waitFor(() => expect(view.getByText('Białoruś, Polska')).toBeTruthy())
      mockLocale = 'be'
      await view.rerender(tree())
      await waitFor(() => expect(view.getByText('Беларусь, Польшча')).toBeTruthy())
      mockLocale = 'ru'
      await view.rerender(tree())
      await waitFor(() => expect(view.getByText('Беларусь, Польша')).toBeTruthy())
      expect(fetchCountries).toHaveBeenCalledTimes(1)
    } finally { view.unmount(); client.clear() }
  })

  it('does not request the dictionary on a fresh Russian home', async () => {
    mockLocale = 'ru'
    const client = new QueryClient()
    const view = await render(<QueryClientProvider client={client}><HomeCountryDictionaryLoader /><CardMetadata /></QueryClientProvider>)
    try {
      expect(view.getByText('Беларусь, Польша')).toBeTruthy()
      expect(fetchCountries).not.toHaveBeenCalled()
      expect(fetchAllFiltersOptimized).not.toHaveBeenCalled()
    } finally { view.unmount(); client.clear() }
  })
})
