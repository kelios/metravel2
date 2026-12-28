/**
 * #5402: на телефоне и планшете последняя страна списка должна прокручиваться выше нижней
 * навигации. Резерв — useScrollBottomPadding, не локальная высота дока.
 * На web панель уже стоит над доком, поэтому отступ списка не удваивается.
 */
import { Platform, StyleSheet } from 'react-native'
import { render } from '@testing-library/react-native'
import type { ComponentProps } from 'react'

import QuestsSidebar from '@/screens/tabs/QuestsSidebar'
import { BOTTOM_DOCK_HEIGHT } from '@/components/layout/bottomDockItemDefs'
import { DESIGN_TOKENS } from '@/constants/designSystem'

jest.mock('expo-router', () => ({ router: { push: jest.fn() } }))
let mockBottom = 0
jest.mock('@/hooks/useSafeAreaInsetsSafe', () => ({
    useSafeAreaInsetsSafe: () => ({ top: 0, bottom: mockBottom, left: 0, right: 0 }),
}))

const colors = {
    primary: '#f5842c',
    text: '#111',
    textMuted: '#888',
    textSubtle: '#555',
    background: '#fff',
    backgroundSecondary: '#eee',
    border: '#ccc',
} as never

const spacingMd = DESIGN_TOKENS.spacing.md
const props = (screenWidth: number): ComponentProps<typeof QuestsSidebar> => ({
    screenWidth,
    colors,
    viewMode: 'list',
    selectedCityId: null,
    activeCountryCode: null,
    nearbyRequesting: false,
    nearbyId: 'nearby',
    kidsFilterId: 'kids',
    bikeFilterId: 'bike',
    areAllCountryGroupsCollapsed: true,
    collapsedCountryCodes: {},
    citiesByCountry: [{ code: 'JP', name: 'Япония', cities: [{ id: 'tokyo', name: 'Токио' }] }],
    cityQuestCountById: { tokyo: 1 },
    spacingMd,
    onSelectCity: jest.fn(),
    onSetViewMode: jest.fn(),
    onToggleCountryGroup: jest.fn(),
    onToggleAllCountryGroups: jest.fn(),
})

async function paddingBottom(screenWidth: number, bottomInset: number) {
    mockBottom = bottomInset
    const screen = await render(<QuestsSidebar {...props(screenWidth)} />)
    return StyleSheet.flatten(screen.getByTestId('quests-sidebar-scroll').props.contentContainerStyle).paddingBottom
}

describe('quest filter list bottom inset (#5402)', () => {
    const originalPlatform = Platform.OS

    afterEach(() => {
        (Platform as { OS: string }).OS = originalPlatform
    })

    it.each(['android', 'ios'] as const)('reserves the dock above the last country on %s', async (os) => {
        (Platform as { OS: string }).OS = os
        expect(await paddingBottom(390, 0)).toBe(BOTTOM_DOCK_HEIGHT + spacingMd)
        expect(await paddingBottom(390, 34)).toBe(BOTTOM_DOCK_HEIGHT + 34 + spacingMd)
        expect(await paddingBottom(390, 0)).toBeGreaterThan(spacingMd)
    })

    it.each(['android', 'ios'] as const)('reserves the dock under the embedded tablet sidebar on %s', async (os) => {
        (Platform as { OS: string }).OS = os
        expect(await paddingBottom(1024, 34)).toBe(BOTTOM_DOCK_HEIGHT + 34 + spacingMd)
    })

    it('does not add dock padding on web', async () => {
        (Platform as { OS: string }).OS = 'web'
        expect(await paddingBottom(390, 0)).toBe(spacingMd)
        expect(await paddingBottom(1024, 0)).toBe(spacingMd)
    })
})
