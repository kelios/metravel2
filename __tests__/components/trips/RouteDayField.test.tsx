import React, { useState } from 'react'
import { Platform } from 'react-native'
import { fireEvent, render } from '@testing-library/react-native'
import RouteDayField from '@/components/trips/planning/RouteDayField'
import { createStyles } from '@/components/trips/planning/RouteBuilder.styles'
import { getThemedColors } from '@/hooks/useTheme'

const colors = getThemedColors(false)
function Fixture() {
  const [day, setDay] = useState('2')
  return <RouteDayField value={day} onChange={setDay} chipDays={[1, 2]}
    colors={colors} styles={createStyles(colors)} />
}

it('announces the current day or no day and synchronizes manual input without reordering choices', async () => {
  const ui = await render(<Fixture />)
  const pressed = (id: string) => {
    const props = ui.getByTestId(id).props
    return Platform.OS === 'web' ? props['aria-pressed'] : props.accessibilityState.selected
  }
  const selection = () => ['route-builder-day-none', 'route-builder-day-chip-1', 'route-builder-day-chip-2'].map(pressed)
  expect(selection()).toEqual([false, false, true])
  await fireEvent.press(ui.getByTestId('route-builder-day-chip-1'))
  expect(selection()).toEqual([false, true, false])
  await fireEvent.press(ui.getByTestId('route-builder-day-none'))
  expect(selection()).toEqual([true, false, false])
  const input = ui.getByLabelText('Номер дня, 1–60')
  await fireEvent.changeText(input, '8')
  expect(selection()).toEqual([false, false, false])
  expect(input.props.value).toBe('8')
  await fireEvent.changeText(input, '02')
  expect(selection()).toEqual([false, false, true])
  await fireEvent.changeText(input, '61')
  expect(selection()).toEqual([false, false, false])
})
