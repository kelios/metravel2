import React from 'react'
import { act, fireEvent, render } from '@testing-library/react-native'
import { Keyboard, View } from 'react-native'

import ModernFilters from '@/components/listTravel/ModernFilters'
import KeyboardAvoidingContainer from '@/components/ui/KeyboardAvoidingContainer'
import { translate as t } from '@/i18n'

const noop = () => undefined

/** #5517: the year is not in the scroll, so nothing can bring it back when the header takes the whole sheet. */
it('gives a short sheet under the keyboard to the year field and keeps its text', async () => {
  const listeners: Record<string, (event?: unknown) => void> = {}
  jest.spyOn(Keyboard, 'metrics').mockReturnValue(undefined)
  jest.spyOn(Keyboard, 'addListener').mockImplementation(((name: string, listener: () => void) => {
    listeners[name] = listener
    return { remove: noop }
  }) as unknown as typeof Keyboard.addListener)
  // iPhone SE on its side.
  jest.spyOn(View.prototype, 'measureInWindow').mockImplementation((callback) => callback(0, 0, 667, 375))
  const groups = ['sort', 'categories'].map((key) => ({ key, title: key, options: [{ id: '1', name: key }] }))
  const view = await render(
    <KeyboardAvoidingContainer>
      <ModernFilters
        filterGroups={groups} selectedFilters={{}} onFilterChange={noop} onResetGroup={noop} onClearAll={noop}
        onYearChange={noop} onClose={noop} showDraftsOnly onToggleDraftsOnly={noop}
      />
    </KeyboardAvoidingContainer>,
  )
  const chrome = () => ['filters-header', 'filter-drafts-only', 'filters-apply-footer'].map((id) => Boolean(view.queryByTestId(id)))
  const year = () => view.getByLabelText(t('travel:components.listTravel.ModernFilters.filtr_po_godu_95020f4a'))
  expect(chrome()).toEqual([true, true, true])
  await fireEvent.changeText(year(), '20')
  await act(async () => { listeners.keyboardDidShow({ endCoordinates: { screenY: 213, height: 162 } }) })
  // `display: none` hides the header from the queries as well.
  expect(chrome()).toEqual([false, false, false])
  expect(year().props.value).toBe('20')
  await act(async () => { listeners.keyboardDidHide() })
  expect(chrome()).toEqual([true, true, true])
  jest.restoreAllMocks()
})
