// #3653: отказ геолокации не оставляет игрока с одной фразой — под сообщением выход:
// поиск города (поле получает фокус) и, где панель городов спрятана в drawer, её открытие.
import React from 'react'
import { TextInput } from 'react-native'
import { fireEvent, render, screen } from '@testing-library/react-native'

jest.mock('@/hooks/useQuestPlayersCount', () => ({ useQuestPlayersCount: () => null }))
jest.mock('@/screens/tabs/QuestsSeoIntroFaq', () => ({ __esModule: true, default: () => null }))

import QuestsContentPanel from '@/screens/tabs/QuestsContentPanel'

const styles = new Proxy({}, { get: () => ({}) })
const DENIED = 'Геолокация запрещена. Показываем весь каталог, пока доступ не разрешён.'
const baseProps = {
  styles,
  colors: new Proxy({}, { get: () => '#000' }),
  dataLoaded: true,
  viewMode: 'map' as const,
  mapSlot: <></>,
  selectedCityId: '__all__',
  selectedCityName: null,
  nearbyId: '__nearby__',
  onSearchChange: jest.fn(),
  questsAll: [],
  questCardWidth: 300,
  userLoc: null,
  isMapAreaActive: false,
  geoMessage: DENIED,
  geoFailed: true,
  geoRequesting: false,
  radiiLg: 12,
  isMobile: false,
  filtersActive: false,
  onResetFilters: jest.fn(),
  onShowNearby: jest.fn(),
  onOpenFilterDrawer: jest.fn(),
  onToggleViewMode: jest.fn(),
}

describe('QuestsContentPanel geolocation fallback (#3653)', () => {
  it('focuses the search field from the refusal message', async () => {
    const focus = jest.spyOn(TextInput.prototype, 'focus').mockImplementation(() => {})
    await render(<QuestsContentPanel {...baseProps} usesFilterDrawer={false} />)
    expect((await screen.findByTestId('quests-geo-message')).props.children).toBe(DENIED)
    fireEvent.press(screen.getByTestId('quests-geo-fallback-search'))
    expect(focus).toHaveBeenCalled()
    // На десктопе панель городов и так рядом — второй кнопки нет.
    expect(screen.queryByTestId('quests-geo-fallback-city')).toBeNull()
    focus.mockRestore()
  })

  it('opens the city drawer where the panel is hidden', async () => {
    const onOpenFilterDrawer = jest.fn()
    await render(<QuestsContentPanel {...baseProps} usesFilterDrawer onOpenFilterDrawer={onOpenFilterDrawer} />)
    fireEvent.press(await screen.findByTestId('quests-geo-fallback-city'))
    expect(onOpenFilterDrawer).toHaveBeenCalledTimes(1)
  })

  it('explains a refusal that came without a reason (the location chunk failed to load)', async () => {
    await render(<QuestsContentPanel {...baseProps} geoMessage="" />)
    expect((await screen.findByTestId('quests-geo-message')).props.children).toBe(
      'Не удалось определить местоположение. Проверьте разрешения браузера и попробуйте ещё раз.',
    )
    expect(screen.getByTestId('quests-geo-fallback-search')).toBeTruthy()
  })

  it('shows no way-out actions for an informational location message', async () => {
    await render(<QuestsContentPanel {...baseProps} geoMessage="Высокая точность местоположения." geoFailed={false} />)
    await screen.findByTestId('quests-geo-message')
    expect(screen.queryByTestId('quests-geo-fallback')).toBeNull()
  })
})
