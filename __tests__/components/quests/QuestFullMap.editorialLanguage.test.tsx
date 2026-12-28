import React from 'react'
import { Platform } from 'react-native'
import { render, waitFor, within } from '@testing-library/react-native'
// The native Jest resolver otherwise picks QuestFullMap.native.tsx.
const QuestFullMap = require('@/components/quests/QuestFullMap.tsx').default
const { getThemedColors } = require('@/constants/designSystem')
const mockSetMarkerAttribute = jest.fn()

jest.mock('@/hooks/useQuestContentLocale', () => ({ useQuestContentLocale: () => 'pl' }))
jest.mock('@/components/quests/useQuestRouteGeometry', () => ({
  useQuestRouteGeometry: () => ({ status: 'fallback', source: 'fallback', track: [], distanceM: 0 }),
  hasRoutedQuestTrack: () => false,
}))
jest.mock('@/components/MapPage/Map/MapCanvas', () => ({
  MapCanvas: ({ children }: { children: () => React.ReactNode }) => <>{children()}</>,
}))
jest.mock('@/utils/loadLeafletRuntime', () => {
  const Group = ({ children }: { children: React.ReactNode }) => <>{children}</>
  return {
    loadLeafletRuntime: async () => ({
      L: { divIcon: () => ({ createIcon: (oldIcon?: object) => oldIcon ?? { setAttribute: mockSetMarkerAttribute } }) },
      RL: { Marker: ({ children, icon }: { children: React.ReactNode; icon: { createIcon: () => unknown } }) => {
        icon.createIcon()
        return <>{children}</>
      }, Popup: Group, FeatureGroup: Group, Polyline: () => null, useMap: () => null },
    }),
  }
})

it('#2482 marks map popup step titles and the toolbar quest title', async () => {
  const originalOS = Platform.OS
  Platform.OS = 'web'
  try {
    const tree = await render(<QuestFullMap title="Тайны дворца" steps={[{ lat: 53, lng: 27, title: 'Лесвіца ў Падміколле' }]} />)
    await waitFor(() => expect(tree.getByText('Тайны дворца')).toBeTruthy())
    const marked = tree.container.queryAll((node) => typeof node.props.lang === 'string')
    expect(marked.some((node) => node.props.lang === 'ru' && node.props.children === 'Тайны дворца')).toBe(true)
    expect(marked.some((node) => node.props.lang === 'be' && node.props.children === 'Лесвіца ў Падміколле')).toBe(true)
  } finally { Platform.OS = originalOS }
})

it('#4027 names individual and grouped Leaflet marker buttons from the displayed stop titles', async () => {
  const originalOS = Platform.OS
  Platform.OS = 'web'
  mockSetMarkerAttribute.mockClear()
  try {
    await render(<QuestFullMap title="Paphos" activeStepIndex={1} steps={[
      { lat: 34.77, lng: 32.42, title: 'Agia Sofia' },
      { lat: 34.78, lng: 32.43, title: 'Rynek' },
      { lat: 34.78, lng: 32.43, title: 'Wieża & plac' },
    ]} />)
    await waitFor(() => {
      expect(mockSetMarkerAttribute).toHaveBeenCalledWith('aria-label', '1. Agia Sofia')
      expect(mockSetMarkerAttribute).toHaveBeenCalledWith('aria-label', '2. Rynek; 3. Wieża & plac')
    })
  } finally { Platform.OS = originalOS }
})


it('names numbered required and optional markers once without changing their visible titles', async () => {
  const originalOS = Platform.OS
  Platform.OS = 'web'
  mockSetMarkerAttribute.mockClear()
  try {
    const tree = await render(<QuestFullMap title="Fixture" steps={[
      { lat: 34.77, lng: 32.42, title: '1. Знак терпения', pointRole: 'required' },
      { lat: 34.78, lng: 32.43, title: '2. Башня', pointRole: 'optional' },
    ]} />)
    await waitFor(() => {
      expect(mockSetMarkerAttribute).toHaveBeenCalledWith('aria-label', '1. Знак терпения · Обязательная точка')
      expect(mockSetMarkerAttribute).toHaveBeenCalledWith('aria-label', expect.stringMatching(/^2\. Башня · /))
      expect(tree.getByText('1. Знак терпения · Обязательная точка')).toBeTruthy()
    })
  } finally { Platform.OS = originalOS }
})

it.each([false, true])('#5397 paints the route status icon with the themed token (dark=%s)', async (isDark) => {
  const originalOS = Platform.OS
  Platform.OS = 'web'
  // The shared setup mocks the theme with the light palette only.
  const colors = getThemedColors(isDark)
  const theme = jest.spyOn(require('@/hooks/useTheme'), 'useThemedColors').mockReturnValue(colors)
  try {
    const tree = await render(
      <QuestFullMap title="Fixture" routeMode="points" steps={[{ lat: 53, lng: 27, title: 'Stop' }]} />,
    )
    const icon = within(tree.getByTestId('quest-map-route-status')).getByTestId('feather-map-pin')
    expect(icon.props.color).toBe(colors.routeStatus)
  } finally { theme.mockRestore(); Platform.OS = originalOS }
})
