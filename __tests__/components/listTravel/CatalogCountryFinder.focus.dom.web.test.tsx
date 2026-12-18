import { fireEvent, within } from '@testing-library/dom'
import '@testing-library/jest-dom'

jest.mock('@/components/ui/Button', () => ({
  __esModule: true,
  default: ({ label, onPress }: { label: string; onPress?: () => void }) =>
    <button type="button" onClick={onPress}>{label}</button>,
}))

it('returns focus to Countries search after Clear disappears, not on ordinary edits', async () => {
  jest.resetModules()
  jest.doMock('react-native', () => jest.requireActual('react-native-web'))
  const { act } = require('react') as typeof import('react')
  const { createRoot } = require('react-dom/client') as typeof import('react-dom/client')
  const { default: CountrySearchOptions } = require('@/components/listTravel/filters/CatalogFilterGroupOptions') as typeof import('@/components/listTravel/filters/CatalogFilterGroupOptions')
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  try {
    await act(async () => root.render(<CountrySearchOptions
      group={{ key: 'countries', title: 'Страны', options: [] }}
      options={[{ id: '1', name: 'Польша' }]}
      render={(options) => options.map(({ id, name }) => <span key={id}>{name}</span>)}
      isLoading={false}
    />))
    const screen = within(host)
    const input = screen.getByRole('textbox', { name: 'Найти страну' })
    await act(async () => { fireEvent.change(input, { target: { value: 'поль' } }) })
    const clear = screen.getByRole('button', { name: 'Очистить поиск' })
    clear.focus()
    const originalFocus = input.focus.bind(input)
    const focus = jest.spyOn(input, 'focus').mockImplementation((options) => {
      expect(clear.isConnected).toBe(false)
      originalFocus(options)
    })
    await act(async () => { fireEvent.click(clear) })
    expect(focus).toHaveBeenCalledTimes(1)
    expect(focus).toHaveBeenCalledWith({ preventScroll: true })
    expect(input).toHaveFocus()
    focus.mockClear()
    await act(async () => { fireEvent.change(input, { target: { value: 'австрия' } }) })
    await act(async () => { fireEvent.change(input, { target: { value: '' } }) })
    expect(focus).not.toHaveBeenCalled()
  } finally {
    await act(async () => root.unmount())
    host.remove()
  }
})
