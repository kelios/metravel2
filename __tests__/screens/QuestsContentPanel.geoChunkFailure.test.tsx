/**
 * #5416: отказ чанка questCatalogGeoModules не подменяет каталог экраном ошибки.
 * Текст отказа лежит в панели, а не в том чанке, который не загрузился.
 */
import { TextInput } from 'react-native'
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native'

jest.mock('@/hooks/useQuestPlayersCount', () => ({ useQuestPlayersCount: () => null }))
jest.mock('@/screens/tabs/QuestsSeoIntroFaq', () => ({ __esModule: true, default: () => null }))
jest.mock('@/screens/tabs/questCatalogGeoModules', () => {
    throw new Error('Loading chunk questCatalogGeoModules failed')
})

import QuestsContentPanel from '@/screens/tabs/QuestsContentPanel'

const styles = new Proxy({}, { get: () => ({}) })
const baseProps = {
    styles,
    colors: new Proxy({}, { get: () => '#000' }),
    dataLoaded: true,
    viewMode: 'list' as const,
    selectedCityId: '__all__',
    selectedCityName: null,
    nearbyId: '__nearby__',
    onSearchChange: jest.fn(),
    questsAll: [],
    questCardWidth: 300,
    userLoc: null,
    isMapAreaActive: false,
    geoMessage: '',
    geoFailed: true,
    geoRequesting: false,
    radiiLg: 12,
    isMobile: false,
    usesFilterDrawer: true,
    filtersActive: false,
    onResetFilters: jest.fn(),
    onShowNearby: jest.fn(),
    onOpenFilterDrawer: jest.fn(),
    onToggleViewMode: jest.fn(),
}

const FAILURE = 'Не удалось определить местоположение. Проверьте разрешения браузера и попробуйте ещё раз.'

beforeEach(() => {
    window.sessionStorage.setItem('mt:chunk-reload-ts', String(Date.now()))
    jest.spyOn(console, 'error').mockImplementation(() => {})
})

afterEach(() => {
    jest.restoreAllMocks()
    window.sessionStorage.clear()
})

it('keeps the catalog and explains a failed geo chunk without that chunk', async () => {
    const focus = jest.spyOn(TextInput.prototype, 'focus').mockImplementation(() => {})
    const onOpenFilterDrawer = jest.fn()
    await render(<QuestsContentPanel {...baseProps} onOpenFilterDrawer={onOpenFilterDrawer} />)

    expect(await screen.findByTestId('quests-content-title', {}, { timeout: 4000 })).toBeTruthy()
    expect(screen.getByTestId('quests-search-input')).toBeTruthy()
    await waitFor(() => {
        expect(screen.getByTestId('quests-geo-message').props.children).toBe(FAILURE)
    }, { timeout: 4000 })

    fireEvent.press(screen.getByTestId('quests-geo-fallback-search'))
    expect(focus).toHaveBeenCalled()
    fireEvent.press(screen.getByTestId('quests-geo-fallback-city'))
    expect(onOpenFilterDrawer).toHaveBeenCalledTimes(1)
    focus.mockRestore()
})
