// #3605: активные условия выдачи видны рядом с результатами и снимаются по одному;
// пустое пересечение объясняется отдельным состоянием с выходом «сбросить все».
import React from 'react'
import { fireEvent, render, screen } from '@testing-library/react-native'

jest.mock('@expo/vector-icons/Feather', () => 'Feather')

import QuestsActiveConditions from '@/screens/tabs/QuestsActiveConditions'
import QuestsCatalogEmptyStates from '@/screens/tabs/QuestsCatalogEmptyStates'

const styles = new Proxy({}, { get: () => ({}) }) as Record<string, any>

describe('QuestsActiveConditions', () => {
  it('lists two or more conditions, each removable on its own', async () => {
    const removeCity = jest.fn()
    const removeKids = jest.fn()
    await render(<QuestsActiveConditions styles={styles} colors={{ primary: '#000' }} conditions={[
      { key: 'place', label: 'Краков', onRemove: removeCity },
      { key: 'slice', label: 'Для детей', onRemove: removeKids },
    ]} />)
    expect(screen.getByTestId('quests-active-conditions').props.accessibilityLabel).toBe('Активные условия')
    fireEvent.press(screen.getByLabelText('Снять условие «Краков»'))
    expect(removeCity).toHaveBeenCalledTimes(1)
    expect(removeKids).not.toHaveBeenCalled()
  })

  it('stays hidden with a single condition', async () => {
    await render(<QuestsActiveConditions styles={styles} colors={{ primary: '#000' }} conditions={[
      { key: 'slice', label: 'Для детей', onRemove: jest.fn() },
    ]} />)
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

  it('keeps «nothing found» for a search on its own', async () => {
    await render(<QuestsCatalogEmptyStates {...base} />)
    expect(screen.getByText('Ничего не найдено')).toBeTruthy()
  })
})
