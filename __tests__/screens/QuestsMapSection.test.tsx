import { act, fireEvent, render, waitFor } from '@testing-library/react-native'
import { Platform } from 'react-native'

import QuestsMapSection from '@/screens/tabs/QuestsMapSection'
import { i18n } from '@/i18n'
import type { QuestMeta } from '@/utils/questAdapters'

const mockWebMap = jest.fn((_props: Record<string, unknown>) => null)
const mockNativeMap = jest.fn((_props: Record<string, unknown>) => null)
const mockRouterPush = jest.fn()

jest.mock('@expo/vector-icons/Feather', () => 'Feather')
jest.mock('expo-router', () => ({ useRouter: () => ({ push: mockRouterPush }) }))
// One `Map` import serves both platforms (Metro resolves it to Map.web on web);
// the mock records which platform rendered it.
jest.mock('@/components/MapPage/Map', () => ({
  __esModule: true,
  default: (props: Record<string, unknown>) =>
    require('react-native').Platform.OS === 'web' ? mockWebMap(props) : mockNativeMap(props),
}))

const colors = {
  primary: '#222',
  textOnPrimary: '#fff',
  warning: '#d97706',
} as never

const makeQuest = (id: string, lat: number, lng: number): QuestMeta => ({
  id,
  numericId: 1,
  title: `Quest ${id}`,
  points: 3,
  cityId: 'warsaw',
  cityName: 'Warsaw',
  lat,
  lng,
  durationMin: 60,
  difficulty: 'easy',
  cover: `https://cdn.example.com/${id}.jpg`,
  ratingAvg: null,
  ratingCount: 0,
  completionsCount: 0,
  viewsCount: 0,
  isCompletedByMe: false,
  firstCompleter: null,
  contentLocale: 'ru',
  availableLocales: ['ru'],
})

const makeProps = (): React.ComponentProps<typeof QuestsMapSection> => ({
  loadingStyle: {},
  colors,
  screenWidth: 1440,
  screenHeight: 900,
  dataLoaded: true,
  quests: [makeQuest('old-town', 52.25, 21.01)],
  cities: [{ id: 'warsaw', name: 'Warsaw', lat: 52.23, lng: 21.0 }],
  selectedCityId: 'warsaw',
  searchTerm: '',
  centerOnQuests: false,
  userLoc: null,
  activeMapAreaCenter: null,
  showMapAreaSearch: false,
  onSearchMapArea: () => {},
  setUserLoc: () => {},
  setPendingMapArea: () => {},
  onRequestUserLocation: async () => {},
})

const lastMapProps = () => mockWebMap.mock.calls[mockWebMap.mock.calls.length - 1]?.[0]

describe('QuestsMapSection', () => {
  beforeEach(() => {
    ;(Platform as { OS: string }).OS = 'web'
    mockWebMap.mockClear()
    mockNativeMap.mockClear()
    mockRouterPush.mockClear()
  })

  it('turns the quests into map points and centres on the selected city', async () => {
    await render(<QuestsMapSection {...makeProps()} />)

    await waitFor(() => expect(mockWebMap).toHaveBeenCalled())
    expect(lastMapProps()).toEqual(
      expect.objectContaining({
        coordinates: { latitude: 52.23, longitude: 21.0 },
        userLocation: null,
        showRadiusCircle: false,
        pointSetFit: { key: 'warsaw' },
        travel: {
          data: [
            expect.objectContaining({
              id: 'old-town',
              coord: '52.25,21.01',
              categoryName: 'Квест',
              urlTravel: expect.stringContaining('/quests/warsaw/old-town'),
              questMeta: expect.objectContaining({ id: 'old-town', cityId: 'warsaw' }),
            }),
          ],
        },
      }),
    )
  })

  it('#4047 localizes the popup country without replacing the city or requiring a country label from the API', async () => {
    const previousLocale = i18n.language
    try {
      await i18n.changeLanguage('en')
      await render(<QuestsMapSection
        {...makeProps()}
        selectedCityId="99"
        quests={[
          { ...makeQuest('vienna', 48.21, 16.37), cityId: '99', cityName: 'Vienna', countryCode: 'AT', countryName: 'Австрия' },
          { ...makeQuest('salzburg', 47.8, 13.04), cityId: '100', cityName: 'Salzburg', countryName: 'Австрия' },
        ]}
        cities={[
          { id: '99', name: 'Wien', lat: 48.21, lng: 16.37, countryCode: 'AT' },
          { id: '100', name: 'Salzburg', lat: 47.8, lng: 13.04, countryCode: 'AT' },
        ]}
      />)
      const expectNames = async (countryName: string) => {
        await waitFor(() => expect(lastMapProps()).toMatchObject({
          travel: {
            data: [
              { questMeta: { cityName: 'Vienna', countryName } },
              { questMeta: { cityName: 'Salzburg', countryName } },
            ],
          },
        }))
      }
      await expectNames('Austria')
      await act(() => i18n.changeLanguage('ru'))
      await expectNames('Австрия')
    } finally {
      await act(() => i18n.changeLanguage(previousLocale))
    }
  })

  it('centres a slice without its own city on the average of its quests', async () => {
    await render(
      <QuestsMapSection
        {...makeProps()}
        selectedCityId="__kids__"
        centerOnQuests
        quests={[makeQuest('a', 52, 21), makeQuest('b', 54, 23)]}
      />,
    )

    await waitFor(() => expect(mockWebMap).toHaveBeenCalled())
    expect(lastMapProps()).toEqual(
      expect.objectContaining({ coordinates: { latitude: 53, longitude: 22 } }),
    )
  })

  it('shows a geolocation-disabled banner for «nearby» without a location', async () => {
    const { getByTestId, getByText } = await render(
      <QuestsMapSection {...makeProps()} selectedCityId="__nearby__" />,
    )

    expect(getByTestId('quests-geo-banner')).toBeTruthy()
    expect(getByText('Геолокация отключена. Показываем все квесты на карте.')).toBeTruthy()
    await waitFor(() => expect(mockWebMap).toHaveBeenCalled())
  })

  it('passes the real user location marker to the map', async () => {
    const { queryByTestId } = await render(
      <QuestsMapSection {...makeProps()} selectedCityId="__nearby__" userLoc={{ lat: 53.91, lng: 27.57 }} />,
    )

    expect(queryByTestId('quests-geo-banner')).toBeNull()
    await waitFor(() => expect(mockWebMap).toHaveBeenCalled())
    expect(lastMapProps()).toEqual(
      expect.objectContaining({
        userLocation: { latitude: 53.91, longitude: 27.57 },
        showRadiusCircle: false,
      }),
    )
  })

  it('#5467 frames the person with the quests nearby and keeps every marker', async () => {
    const userLoc = { lat: 52.2, lng: 21 }
    const quests = [makeQuest('near', 52.25, 21.01), makeQuest('far', 41.7, 44.8)]
    const onRequestUserLocation = jest.fn()
    const props = { ...makeProps(), quests, userLoc, onRequestUserLocation }
    const { rerender } = await render(<QuestsMapSection {...props} selectedCityId="__all__" />)
    await waitFor(() => expect(mockWebMap).toHaveBeenCalled())
    const points = [{ coord: '52.2,21' }, { coord: '52.25,21.01' }]
    expect(lastMapProps().pointSetFit).toEqual({ key: 'me:__all__', points, passive: true })
    expect(lastMapProps().travel.data).toHaveLength(2)
    expect(lastMapProps().onRequestUserLocation).toBe(onRequestUserLocation)

    await rerender(<QuestsMapSection {...props} selectedCityId="__nearby__" />)
    expect(lastMapProps().pointSetFit).toEqual({ key: 'me:__nearby__', points, passive: false })

    // Поиск, область карты и страна — свой набор, кадр вокруг человека их не заменяет.
    await rerender(<QuestsMapSection {...props} selectedCityId="__all__" searchTerm="far" />)
    expect(lastMapProps().pointSetFit).toBeNull()
    await rerender(<QuestsMapSection {...props} selectedCityId="__country__:PL" centerOnQuests />)
    expect(lastMapProps().pointSetFit).toBeNull()
    await rerender(<QuestsMapSection {...props} selectedCityId="__all__" activeMapAreaCenter={{ latitude: 50, longitude: 20 }} />)
    expect(lastMapProps().pointSetFit).toBeNull()
  })

  it('keeps the map mounted with zero results', async () => {
    await render(
      <QuestsMapSection
        {...makeProps()}
        quests={[]}
        activeMapAreaCenter={{ latitude: 52.2, longitude: 21.0 }}
      />,
    )

    await waitFor(() => expect(mockWebMap).toHaveBeenCalled())
    expect(lastMapProps()).toEqual(
      expect.objectContaining({
        travel: { data: [] },
        coordinates: { latitude: 52.2, longitude: 21.0 },
        pointSetFit: null,
      }),
    )
  })

  it('shows the search-this-area action and stores a moved map area without event flags', async () => {
    const setPendingMapArea = jest.fn()
    const onSearchMapArea = jest.fn()
    const { getByTestId } = await render(
      <QuestsMapSection
        {...makeProps()}
        showMapAreaSearch
        setPendingMapArea={setPendingMapArea}
        onSearchMapArea={onSearchMapArea}
      />,
    )

    await fireEvent.press(getByTestId('quests-map-search-area'))
    expect(onSearchMapArea).toHaveBeenCalledTimes(1)
    await waitFor(() => expect(mockWebMap).toHaveBeenCalled())

    const bbox = { south: 53.8, west: 27.4, north: 54, east: 27.7 }
    lastMapProps().onMapMove({ latitude: 53.9, longitude: 27.56, bbox, zoom: 11, userInitiated: true })
    expect(setPendingMapArea).toHaveBeenCalledTimes(1)
    expect(setPendingMapArea).toHaveBeenCalledWith({ latitude: 53.9, longitude: 27.56, bbox, zoom: 11 })

    lastMapProps().onMapMove({ latitude: Number.NaN, longitude: 27.56 })
    lastMapProps().onMapMove(null)
    expect(setPendingMapArea).toHaveBeenCalledTimes(1)
  })

  it('stores the map position of the player and keeps the same object for an unchanged point', async () => {
    const setUserLoc = jest.fn()
    await render(<QuestsMapSection {...makeProps()} setUserLoc={setUserLoc} />)
    await waitFor(() => expect(mockWebMap).toHaveBeenCalled())

    lastMapProps().onUserLocationChange(null)
    lastMapProps().onUserLocationChange({ latitude: Number.NaN, longitude: 27.56 })
    expect(setUserLoc).not.toHaveBeenCalled()

    lastMapProps().onUserLocationChange({ latitude: 53.9, longitude: 27.56 })
    expect(setUserLoc).toHaveBeenCalledTimes(1)
    const update = setUserLoc.mock.calls[0][0] as (prev: unknown) => unknown
    expect(update(null)).toEqual({ lat: 53.9, lng: 27.56, accuracyMeters: null })
    const same = { lat: 53.900001, lng: 27.560001, accuracyMeters: 12 }
    expect(update(same)).toBe(same)
    expect(update({ lat: 52.23, lng: 21.01, accuracyMeters: 12 })).toEqual({ lat: 53.9, lng: 27.56, accuracyMeters: null })
  })

  it('renders the native map without the web chunk and opens a quest from its marker', async () => {
    ;(Platform as { OS: string }).OS = 'android'
    await render(<QuestsMapSection {...makeProps()} />)

    expect(mockWebMap).not.toHaveBeenCalled()
    const nativeProps = mockNativeMap.mock.calls[mockNativeMap.mock.calls.length - 1]?.[0] as {
      onMarkerSelect: (point?: { questMeta?: { id: string; cityId: string } }) => void
    }
    expect(nativeProps).toMatchObject({ pointsOnly: true, questCatalog: true })
    nativeProps.onMarkerSelect({ questMeta: { id: 'old-town', cityId: 'warsaw' } })
    expect(mockRouterPush).toHaveBeenCalledWith('/quests/warsaw/old-town')

    nativeProps.onMarkerSelect({})
    expect(mockRouterPush).toHaveBeenCalledTimes(1)
  })

  it('shows only the loader until the catalog is loaded', async () => {
    const { queryByTestId } = await render(
      <QuestsMapSection {...makeProps()} dataLoaded={false} selectedCityId="__nearby__" />,
    )

    expect(queryByTestId('quests-geo-banner')).toBeNull()
    expect(mockWebMap).not.toHaveBeenCalled()
  })
})
