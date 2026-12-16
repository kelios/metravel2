import { act, fireEvent, render, screen } from '@testing-library/react-native'

import RouteElevationProfile from '@/components/travel/details/sections/RouteElevationProfile'
import { i18n } from '@/i18n'

jest.mock('@/api/miscOptimized', () => ({
  fetchFiltersOptimized: () => Promise.resolve({ transports: [] }),
}))

describe('RouteElevationProfile', () => {
  it('distinguishes existing route-file actions without changing the callback', async () => {
    const waypoint = (coord: string, elevation: number) => ({ coord, elevation })
    const preview = { linePoints: [waypoint('53.9,27.56', 905), waypoint('53.92,27.58', 906)], elevationProfile: [] } as any
    const download = jest.fn()
    const { rerender } = await render(<RouteElevationProfile
      preview={preview} canDownloadTrack downloadFileName="rzaska-zabierzow" onDownloadTrack={download}
    />)

    expect(screen.getByText('GPX')).toBeTruthy()
    await fireEvent.press(screen.getByRole('button', { name: 'Скачать файл маршрута GPX: rzaska-zabierzow' }))
    expect(download).toHaveBeenCalledTimes(1)

    await rerender(<RouteElevationProfile
      preview={preview} canDownloadTrack downloadFileFormat="KML" downloadFileName="test-route" onDownloadTrack={download}
    />)
    expect(screen.getByText('KML')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Скачать маршрут · KML · test-route' })).toBeTruthy()
    expect(screen.queryByText('GPX')).toBeNull()
  })

  it('renders richer route metrics and key point cards', async () => {
    const preview = {
      linePoints: [
        { coord: '53.9,27.56', elevation: 905 },
        { coord: '53.9338,27.56', elevation: 1030 },
        { coord: '53.9676,27.56', elevation: 1145 },
      ],
      elevationProfile: [
        { distanceKm: 0, elevationM: 905 },
        { distanceKm: 3.75, elevationM: 1030 },
        { distanceKm: 7.5, elevationM: 1145 },
      ],
    } as any

    await render(
      <RouteElevationProfile
        title="Профиль высот: Маршрут"
        preview={preview}
        transportHints={['Пешком']}
        keyPointLabels={{
          startName: 'Witow',
          peakName: 'Schronisko',
          finishName: 'Парковка',
        }}
      />
    )

    expect(screen.getByText('Профиль высот: Маршрут')).toBeTruthy()
    expect(screen.getByText('7,5 км • +240 м набора • пик 1\u00a0145 м • 32 м/км')).toBeTruthy()
    expect(screen.getByText('Дистанция')).toBeTruthy()
    expect(screen.getByText('Набор')).toBeTruthy()
    expect(screen.getByText('Сброс')).toBeTruthy()
    expect(screen.getByText('Перепад')).toBeTruthy()
    await fireEvent(screen.getByTestId('route-elevation-profile'), 'layout', {
      nativeEvent: { layout: { width: 360, height: 240 } },
    })

    expect(screen.getByText('Старт')).toBeTruthy()
    expect(screen.getByText('Высшая точка')).toBeTruthy()
    expect(screen.getByText('Финиш')).toBeTruthy()
    expect(screen.getByText('Witow')).toBeTruthy()
    expect(screen.getByText('Schronisko')).toBeTruthy()
    expect(screen.getByText('Парковка')).toBeTruthy()
    expect(screen.getByText('Транспорт: Пешком')).toBeTruthy()
  })

  it('keeps a transport row before a dictionary id resolves', async () => {
    const preview = {
      linePoints: [
        { coord: '53.9,27.56', elevation: 905 },
        { coord: '53.92,27.58', elevation: 906 },
      ],
      elevationProfile: [],
    } as any

    await render(<RouteElevationProfile preview={preview} transportHints={['7']} />)

    expect(screen.getByTestId('route-elevation-transport')).toBeTruthy()
    expect(screen.queryByText(/Транспорт:/)).toBeNull()
  })

  it('updates the ascent and descent labels on language change without remounting', async () => {
    const originalLanguage = i18n.language
    await i18n.changeLanguage('ru')
    try {
      const preview = {
        linePoints: [
          { coord: '53.9,27.56', elevation: 905 },
          { coord: '53.93,27.56', elevation: 1030 },
          { coord: '53.96,27.56', elevation: 1010 },
        ],
        elevationProfile: [
          { distanceKm: 0, elevationM: 905 },
          { distanceKm: 3, elevationM: 1030 },
          { distanceKm: 6, elevationM: 1010 },
        ],
      }
      await render(<RouteElevationProfile preview={preview} />)
      await fireEvent(screen.getByTestId('route-elevation-profile'), 'layout', {
        nativeEvent: { layout: { width: 800, height: 240 } },
      })

      expect(screen.getByText('Набор')).toBeTruthy()
      expect(screen.getByText('Сброс')).toBeTruthy()

      await act(async () => { await i18n.changeLanguage('en') })

      expect(screen.getByText('Elevation gain')).toBeTruthy()
      expect(screen.getByText('Elevation loss')).toBeTruthy()
      expect(screen.getByText('+125 m')).toBeTruthy()
      expect(screen.getByText('-20 m')).toBeTruthy()
      expect(screen.getByText(/\+125 m elevation gain/)).toBeTruthy()
      expect(screen.queryByText('Set')).toBeNull()
      expect(screen.queryByText('Reset')).toBeNull()
    } finally {
      await act(async () => { await i18n.changeLanguage(originalLanguage) })
    }
  })
})
