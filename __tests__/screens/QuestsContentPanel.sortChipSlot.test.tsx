/**
 * #5412: чип сортировки на desktop не сдвигается, когда к счётчику дописывается
 * число игроков. Ряд тянется на всю ширину шапки, чип прижат к правому краю.
 * Многоточие и высота ряда — контракт #3870.
 */
import { Platform, StyleSheet } from 'react-native'
import { render } from '@testing-library/react-native'

import { getStyles } from '@/screens/tabs/QuestsScreen.styles'
import QuestsContentPanel from '@/screens/tabs/QuestsContentPanel'

let mockPlayers: number | null = null
jest.mock('@/hooks/useQuestPlayersCount', () => ({ useQuestPlayersCount: () => mockPlayers }))
jest.mock('@/screens/tabs/QuestsSeoIntroFaq', () => ({ __esModule: true, default: () => null }))

const colors = new Proxy({}, { get: () => '#111' })
const stylesAt = (width: number) => getStyles(colors as never, width, 900, 0)
const baseProps = {
    colors,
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
    geoMessage: null,
    geoRequesting: false,
    radiiLg: 12,
    isMobile: false,
    filtersActive: false,
    availableSortOrders: ['popular' as const],
    onResetFilters: jest.fn(),
    onShowNearby: jest.fn(),
    onOpenFilterDrawer: jest.fn(),
    onToggleViewMode: jest.fn(),
}

const slotMargin = (node: { props: { style?: unknown } }) => StyleSheet.flatten(node.props.style).marginLeft

beforeEach(() => {
    (Platform as { OS: string }).OS = 'web'
    mockPlayers = null
})

it('keeps the desktop sort chip at the end of a stretched count row', () => {
    for (const width of [1280, 1440]) {
        const styles = stylesAt(width)
        expect(StyleSheet.flatten(styles.sortChipSlot)).toMatchObject({ marginLeft: 'auto', flexShrink: 0 })
        expect(StyleSheet.flatten(styles.contentCountRow)).toMatchObject({
            alignSelf: 'stretch',
            flexGrow: 1,
            flexWrap: 'nowrap',
            minHeight: 20,
        })
        expect(StyleSheet.flatten(styles.contentCount)).toMatchObject({ flexShrink: 1, minWidth: 0 })
    }
    expect(StyleSheet.flatten(stylesAt(1280).contentTitleBlock).minHeight).toBe(60)
    const phone = stylesAt(390)
    expect(StyleSheet.flatten(phone.sortChipSlot).marginLeft).toBeUndefined()
    expect(StyleSheet.flatten(phone.contentCountRow).alignSelf).toBeUndefined()
})

it('uses the same end slot before and after the player count arrives', async () => {
    const styles = stylesAt(1280)
    const view = await render(<QuestsContentPanel {...baseProps} styles={styles} dataLoaded={false} questsAll={[]} />)
    const reserved = view.getByTestId('quests-sort-slot', { includeHiddenElements: true })
    expect(slotMargin(reserved)).toBe('auto')

    mockPlayers = null
    await view.rerender(<QuestsContentPanel {...baseProps} styles={styles} />)
    const beforePlayers = view.getByTestId('quests-sort-slot')
    expect(slotMargin(beforePlayers)).toBe('auto')
    const countLine = () => {
        const found: { props: { children?: unknown; numberOfLines?: number } }[] = []
        const visit = (node: { props?: { children?: unknown; numberOfLines?: number }; children?: unknown[] }) => {
            if (node?.props?.numberOfLines === 1) found.push(node)
            for (const child of node?.children ?? []) {
                if (child && typeof child === 'object') visit(child as never)
            }
        }
        visit(view.getByTestId('quests-count-row'))
        return found[0]
    }
    const shortText = String(countLine()?.props.children)
    expect(shortText).not.toContain('12000')

    mockPlayers = 12000
    // `memo` пропускает повтор с теми же пропсами и не перечитывает число игроков.
    await view.rerender(<QuestsContentPanel {...baseProps} styles={styles} radiiLg={13} />)
    expect(slotMargin(view.getByTestId('quests-sort-slot'))).toBe('auto')
    const longCount = countLine()
    expect(String(longCount?.props.children)).not.toBe(shortText)
    expect(String(longCount?.props.children)).toContain('12000')
    expect(longCount?.props.numberOfLines).toBe(1)
})
