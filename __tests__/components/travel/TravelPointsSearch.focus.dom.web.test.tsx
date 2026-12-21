import { fireEvent, within } from '@testing-library/dom'
import '@testing-library/jest-dom'

jest.mock('@expo/vector-icons/Feather', () => () => null)
jest.mock('@/components/travel/TravelDetailSkeletons', () => ({ PointListSkeleton: () => null }))
jest.mock('@/components/travel/details/travelPageDeferredWidgets', () => ({ TravelPointAccessReportHost: () => null }))
jest.mock('@/components/travel/PointList', () => ({
  __esModule: true,
  default: ({ search }: { search?: { render: (found: number, total: number) => ReturnType<typeof import('react').createElement> } }) =>
    search?.render(1, 2) ?? null,
}))
jest.mock('@/components/ui/Button', () => ({
  __esModule: true,
  default: ({ label, onPress }: { label: string; onPress?: () => void }) =>
    <button type="button" onClick={onPress}>{label}</button>,
}))

it('restores focus to the collection finder only after Clear unmounts', async () => {
  jest.resetModules()
  jest.doMock('react-native', () => jest.requireActual('react-native-web'))
  const { act, createRef } = require('react') as typeof import('react')
  const { createRoot } = require('react-dom/client') as typeof import('react-dom/client')
  const { TravelPointsBlock } = require('@/components/travel/details/sections/TravelPointsBlock') as typeof import('@/components/travel/details/sections/TravelPointsBlock')
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  try {
    await act(async () => root.render(<TravelPointsBlock
      anchors={{ points: createRef() } as any}
      handlePointCardPress={() => {}}
      styles={{}}
      travel={{ id: 638, travelAddress: [{ id: '1', address: 'Родник', coord: '52.1,23.7' }] } as any}
    />))
    const screen = within(host)
    const input = screen.getByRole('textbox', { name: 'Найти место по названию или типу' })
    await act(async () => { fireEvent.change(input, { target: { value: 'родник' } }) })
    const clear = screen.getByRole('button', { name: 'Очистить' })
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
    await act(async () => { fireEvent.change(input, { target: { value: 'озеро' } }) })
    await act(async () => { fireEvent.change(input, { target: { value: '' } }) })
    expect(focus).not.toHaveBeenCalled()
  } finally {
    await act(async () => root.unmount())
    host.remove()
  }
})
