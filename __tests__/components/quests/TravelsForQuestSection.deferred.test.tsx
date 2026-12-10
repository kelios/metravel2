/**
 * Web quest detail defers `/travels/near-location/` until the block is on screen.
 * The city hub does not. `useProgressiveLoad` is stubbed: the host `View` ref is
 * not a DOM node, so the real observer never runs here. The hook's own test covers
 * visibility-only loading.
 */
import React from 'react'
import { render } from '@testing-library/react-native'

import type { ProgressiveLoadConfig } from '@/hooks/useProgressiveLoading'

let mockShouldLoad = false
const mockLoadConfigs: ProgressiveLoadConfig[] = []
jest.mock('@/hooks/useProgressiveLoading', () => ({
  useProgressiveLoad: (config: ProgressiveLoadConfig) => {
    mockLoadConfigs.push(config)
    return { shouldLoad: mockShouldLoad, setElementRef: jest.fn() }
  },
}))

jest.mock('@/hooks/useResponsive', () => {
  const actual = jest.requireActual('@/hooks/useResponsive')
  return { ...actual, useResponsive: () => ({ ...actual.useResponsive(), isHydrated: true, isMobile: false }) }
})

jest.mock('@/components/ui/UnifiedTravelCard', () => ({
  __esModule: true,
  default: (props: { testID?: string }) => {
    const ReactActual = require('react')
    const { View } = require('react-native')
    return ReactActual.createElement(View, { testID: props.testID })
  },
}))

jest.mock('expo-router', () => ({ useRouter: () => ({ push: jest.fn() }) }))
jest.mock('@/hooks/useTheme', () => ({
  useThemedColors: () => ({ text: '#111827', textMuted: '#6b7280', surface: '#ffffff' }),
}))

const mockUseTravelsForQuest = jest.fn((_query: unknown, _options: unknown) => ({
  loading: false,
  matches: [{
    travel: { id: 196, name: 'Маршрут по Ошмянам', slug: 'oshmyany-route', cityName: 'Ошмяны', countryName: 'Беларусь' },
    score: 100,
    distanceKm: 1,
  }],
}))
jest.mock('@/hooks/useTravelsForQuest', () => ({
  useTravelsForQuest: (query: unknown, options: unknown) => mockUseTravelsForQuest(query, options),
}))

import { TravelsForQuestSection } from '@/components/quests/TravelsForQuestSection'

const first = { lat: 52.09856, lng: 23.68938 }

describe('TravelsForQuestSection near-start loading', () => {
  beforeEach(() => {
    mockShouldLoad = false
    mockLoadConfigs.length = 0
    mockUseTravelsForQuest.mockClear()
  })

  it('does not request nearby articles until the web detail block is visible', async () => {
    const view = await render(
      <TravelsForQuestSection cityName="Брест" countryCode="BY" nearQuestStart coords={[first]} />,
    )
    expect(mockLoadConfigs.at(-1)).toMatchObject({ priority: 'low', threshold: 0, disableFallbackOnWeb: true, enabled: true })
    expect(mockUseTravelsForQuest).toHaveBeenLastCalledWith(
      { coords: [first] },
      expect.objectContaining({ enabled: false, authoritativeOnly: true, limit: 8 }),
    )
    expect(view.getByTestId('quest-travels-anchor')).toBeTruthy()
    expect(view.queryByTestId('quest-travel-card-196')).toBeNull()
  })

  it('requests and shows the cards once the block is visible', async () => {
    mockShouldLoad = true
    const view = await render(
      <TravelsForQuestSection cityName="Брест" countryCode="BY" nearQuestStart coords={[first]} />,
    )
    expect(mockUseTravelsForQuest).toHaveBeenLastCalledWith(
      { coords: [first] },
      expect.objectContaining({ enabled: true, authoritativeOnly: true, limit: 8 }),
    )
    expect(view.getByTestId('quest-travel-card-196')).toBeTruthy()
    expect(view.queryByTestId('quest-travels-anchor')).toBeNull()
  })

  it('keeps the city hub eager while the detail gate is closed', async () => {
    const view = await render(<TravelsForQuestSection cityName="Ошмяны" countryName="Беларусь" />)
    expect(mockLoadConfigs.at(-1)).toMatchObject({ enabled: false })
    expect(mockUseTravelsForQuest).toHaveBeenLastCalledWith(
      expect.objectContaining({ cityName: 'Ошмяны' }),
      expect.objectContaining({ enabled: true, authoritativeOnly: false }),
    )
    expect(view.getByTestId('quest-travel-card-196')).toBeTruthy()
    expect(view.queryByTestId('quest-travels-anchor')).toBeNull()
  })
})
