// #3605: активные условия выдачи видны рядом с результатами и снимаются по одному;
// пустое пересечение объясняется отдельным состоянием с выходом «сбросить все».
import React from 'react'
import { fireEvent, render, screen } from '@testing-library/react-native'

jest.mock('@expo/vector-icons/Feather', () => 'Feather')

import QuestsActiveConditions from '@/screens/tabs/QuestsActiveConditions'
import QuestsCatalogEmptyStates from '@/screens/tabs/QuestsCatalogEmptyStates'
import type { QuestCatalogConditionsModel } from '@/screens/tabs/questCatalogResults'
import { ALL_QUESTS_ID, COMPLETED_FILTER_ID, KIDS_FILTER_ID } from '@/utils/questCatalogSelection'

const styles = new Proxy({}, { get: () => ({}) }) as Record<string, any>

const model = (overrides: Partial<QuestCatalogConditionsModel> = {}): QuestCatalogConditionsModel => ({
  selectionRef: { current: `7&${KIDS_FILTER_ID}` }, placeId: '7', sliceId: KIDS_FILTER_ID, placeName: 'Краков',
  themeLabel: null, searchTerm: '', mapAreaActive: false, select: jest.fn(), clearMapArea: jest.fn(), clearSearch: jest.fn(),
  ...overrides,
})

describe('QuestsActiveConditions', () => {
  it('lists two or more conditions, each removable on its own', async () => {
    const conditions = model({ searchTerm: 'Длинный поисковый запрос' })
    await render(<QuestsActiveConditions styles={styles} colors={{ primary: '#000' }} model={conditions} />)
    const toolbar = screen.getByTestId('quests-active-conditions')
    expect(toolbar.props.accessibilityLabel).toBe('Активные условия')
    expect(toolbar.queryAll((item) => item.props.horizontal === true && item.props.keyboardShouldPersistTaps === 'handled')).toHaveLength(1)
    await fireEvent.press(screen.getByLabelText('Снять условие «Краков»'))
    expect(conditions.clearMapArea).toHaveBeenCalledTimes(1)
    expect(conditions.select).toHaveBeenCalledWith(KIDS_FILTER_ID)
    await fireEvent.press(screen.getByLabelText('Снять условие «Для детей»'))
    expect(conditions.select).toHaveBeenLastCalledWith('7')
    await fireEvent.press(screen.getByTestId('quests-condition-search'))
    expect(conditions.clearSearch).toHaveBeenCalledTimes(1)
  })

  it('stays hidden with a single condition', async () => {
    await render(<QuestsActiveConditions styles={styles} colors={{ primary: '#000' }}
      model={model({ selectionRef: { current: KIDS_FILTER_ID }, placeId: ALL_QUESTS_ID, placeName: null })} />)
    expect(screen.queryByTestId('quests-active-conditions')).toBeNull()
  })
})

describe('QuestsCatalogEmptyStates for combined conditions', () => {
  const base = {
    styles: {} as never, searchActive: true, empty: true, isMapAreaActive: false, nearbyWithLocation: false,
    citySelected: true, completedSlice: false, isMobile: false, onClearSearch: jest.fn(), onResetFilters: jest.fn(),
  }

  it('explains an empty intersection and clears every condition', async () => {
    const onClearConditions = jest.fn()
    await render(<QuestsCatalogEmptyStates {...base} combinedConditions onClearConditions={onClearConditions} />)
    expect(screen.getByText('Нет квестов под все условия')).toBeTruthy()
    expect(screen.queryByText('Ничего не найдено')).toBeNull()
    fireEvent.press(screen.getByText('Сбросить все условия'))
    expect(onClearConditions).toHaveBeenCalledTimes(1)
  })

  it('clears the search and resets place and slice without a dedicated handler', async () => {
    const onClearSearch = jest.fn()
    const onResetFilters = jest.fn()
    await render(<QuestsCatalogEmptyStates {...base} combinedConditions onClearSearch={onClearSearch} onResetFilters={onResetFilters} />)
    await fireEvent.press(screen.getByText('Сбросить все условия'))
    expect(onClearSearch).toHaveBeenCalledTimes(1)
    expect(onResetFilters).toHaveBeenCalledTimes(1)
  })

  it('keeps «nothing found» for a search on its own', async () => {
    await render(<QuestsCatalogEmptyStates {...base} />)
    expect(screen.getByText('Ничего не найдено')).toBeTruthy()
  })

  // #5536 / #5537
  const berlin = model({ placeId: ALL_QUESTS_ID, placeName: null, searchTerm: 'Berlin' })

  it('names what the same search finds in the whole catalogue and keeps the search', async () => {
    const onResetFilters = jest.fn()
    const onClearSearch = jest.fn()
    await render(<QuestsCatalogEmptyStates {...base} combinedConditions conditions={model({ searchTerm: 'минск' })} searchTotal={14}
      onClearSearch={onClearSearch} onResetFilters={onResetFilters} />)
    expect(screen.getByText('По запросу «минск» во всём каталоге: 14 квестов.')).toBeTruthy()
    expect(screen.getByText('Попросить квест')).toBeTruthy()
    await fireEvent.press(screen.getByText('Показать 14 квестов'))
    expect(onResetFilters).toHaveBeenCalledTimes(1)
    expect(onClearSearch).not.toHaveBeenCalled()
  })

  it('uses the singular form for one quest outside a slice', async () => {
    await render(<QuestsCatalogEmptyStates {...base} combinedConditions conditions={berlin} searchTotal={1} />)
    expect(screen.getByText('Показать 1 квест')).toBeTruthy()
  })

  it('does not promise exact matches when the catalogue has only similar quests', async () => {
    const searchTerm = 'очень длинный запрос про харьков'
    await render(<QuestsCatalogEmptyStates {...base} combinedConditions conditions={model({ searchTerm })} searchTotal={3} searchApproximate />)
    expect(screen.getByText('Точных совпадений с «очень длинный запрос про…» нет. Похожие во всём каталоге: 3 квеста.')).toBeTruthy()
  })

  it('offers a request instead of a number when nothing matches anywhere', async () => {
    await render(<QuestsCatalogEmptyStates {...base} combinedConditions conditions={model({ searchTerm: 'абвгд' })} searchTotal={0} />)
    expect(screen.queryByText(/Показать/)).toBeNull()
    expect(screen.getByText('Попросить квест')).toBeTruthy()
    expect(screen.getByText('Сбросить все условия')).toBeTruthy()
  })

  it('does not ask to request a quest for an empty personal slice', async () => {
    await render(<QuestsCatalogEmptyStates {...base} combinedConditions searchActive={false} conditions={model({ sliceId: COMPLETED_FILTER_ID })} />)
    expect(screen.getByText('Сбросить все условия')).toBeTruthy()
    expect(screen.queryByText('Попросить квест')).toBeNull()
  })

  it('shows only the request row above similar quests', async () => {
    await render(<QuestsCatalogEmptyStates {...base} empty={false} conditions={berlin} searchTotal={25} searchApproximate />)
    expect(screen.getByTestId('quest-request-open')).toBeTruthy()
    expect(screen.queryByText('Ничего не найдено')).toBeNull()
  })

  it('hides the request while the search itself is unavailable', async () => {
    await render(<QuestsCatalogEmptyStates {...base} conditions={berlin} retrySearch={jest.fn()} />)
    expect(screen.queryByText('Попросить квест')).toBeNull()
  })

  it('opens the form with the search and, without a search, with place and slice', async () => {
    const view = await render(<QuestsCatalogEmptyStates {...base} conditions={berlin} />)
    await fireEvent.press(screen.getByText('Попросить квест'))
    expect((await screen.findByTestId('quest-request-message')).props.value).toBe('Berlin')
    await view.unmount()

    await render(<QuestsCatalogEmptyStates {...base} combinedConditions searchActive={false} conditions={model()} />)
    await fireEvent.press(screen.getByText('Попросить квест'))
    expect((await screen.findByTestId('quest-request-message')).props.value).toBe('Краков, Квесты для детей')
  })
})
