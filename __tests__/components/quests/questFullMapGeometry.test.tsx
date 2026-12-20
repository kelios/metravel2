import React from 'react'
import { Platform, StyleSheet } from 'react-native'
import { render, waitFor } from '@testing-library/react-native'
import { createQuestFullMapStyles, QUEST_MAP_POPUP_OPTIONS } from '@/components/quests/questFullMapStyles'
// The native Jest resolver otherwise picks QuestFullMap.native.tsx.
const QuestFullMap = require('@/components/quests/QuestFullMap.tsx').default

const mockPopupProps: Array<Record<string, unknown>> = []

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
      L: { divIcon: () => ({ createIcon: () => ({ setAttribute: () => undefined }) }) },
      RL: {
        Marker: ({ children }: { children: React.ReactNode }) => <>{children}</>,
        Popup: ({ children, ...props }: { children: React.ReactNode }) => {
          mockPopupProps.push(props)
          return <>{children}</>
        },
        FeatureGroup: Group,
        Polyline: () => null,
        useMap: () => null,
      },
    }),
  }
})

const colors = new Proxy({}, { get: () => '#000000' }) as never

describe('quest web map geometry', () => {
  afterEach(() => jest.restoreAllMocks())

  it.each([false, true])('lets the map fill only the space under the toolbar and status row (mobile=%s)', (isMobile) => {
    const styles = createQuestFullMapStyles(colors, isMobile)
    const mapBox = StyleSheet.flatten(styles.mapBox)
    // The wrap clips with overflow:hidden; a floor above the remaining height
    // hid the map bottom and let a focused marker scroll the wrap (Krakow 20.12).
    expect(mapBox.flex).toBe(1)
    expect(mapBox.minHeight ?? 0).toBe(0)
  })

  it('pans a point popup clear of the Leaflet zoom control', async () => {
    expect(QUEST_MAP_POPUP_OPTIONS.autoPan).toBe(true)
    // Zoom control: 10px margin + 48px wide; Leaflet paints controls above popups.
    expect(QUEST_MAP_POPUP_OPTIONS.autoPanPaddingTopLeft[0]).toBeGreaterThanOrEqual(58)

    jest.replaceProperty(Platform, 'OS', 'web')
    mockPopupProps.length = 0
    await render(<QuestFullMap title="Краков" steps={[{ lat: 50.06, lng: 19.93, title: 'Барбакан' }]} />)
    await waitFor(() => expect(mockPopupProps.length).toBeGreaterThan(0))
    expect(mockPopupProps.at(-1)).toMatchObject(QUEST_MAP_POPUP_OPTIONS)
  })
})
