/**
 * #4357: в режиме «список» действие над точкой (сообщение о доступе) — кнопка
 * строки рядом с утилитами; без действий строка не меняется.
 */

import { fireEvent, render } from '@testing-library/react-native'

import PointListRow from '@/components/travel/PointListRow'

jest.mock('@/components/ui/ImageCardMedia', () => ({ __esModule: true, default: () => null }))
jest.mock('@/components/navigation/PointNavigationMenu', () => ({ __esModule: true, default: () => null }))

const baseProps = {
  colors: { primary: '#2563eb', primaryDark: '#1d4ed8', textMuted: '#6b7280' },
  index: 0,
  onCopy: jest.fn(),
  onOpenMap: jest.fn(),
  onShare: jest.fn(),
  point: { id: '7', address: 'Замок Гольшаны', coord: '54.25,26.01' },
  styles: {},
}

describe('PointListRow extra actions', () => {
  it('renders each point action as a labelled button with a stable test id', async () => {
    const onPress = jest.fn()
    const view = await render(
      <PointListRow
        {...baseProps}
        extraActions={[{
          key: 'access-report',
          label: 'Сообщить об изменении доступа',
          accessibilityLabel: 'Сообщить об изменении доступа к месту «Замок Гольшаны»',
          icon: 'flag',
          onPress,
        }]}
      />,
    )

    const button = view.getByTestId('travel-point-access-report-7')
    expect(view.getByLabelText('Сообщить об изменении доступа к месту «Замок Гольшаны»')).toBeTruthy()
    await fireEvent.press(button)
    expect(onPress).toHaveBeenCalledTimes(1)
  })

  it('adds nothing when the point has no extra actions', async () => {
    const view = await render(<PointListRow {...baseProps} />)
    expect(view.queryByTestId('travel-point-access-report-7')).toBeNull()
  })
})
