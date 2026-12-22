import { createRef } from 'react'
import { fireEvent, render } from '@testing-library/react-native'
import { Platform, StyleSheet, Text, View } from 'react-native'

import Button from '@/components/ui/Button'

// Covers the canonical Button contract, including the design-system unification
// additions: variants `soft` / `danger-outline`, `iconOnly`, and `accessibilityHint`.
describe('ui/Button', () => {
  it('renders the label and fires onPress', async () => {
    const onPress = jest.fn()
    const { getByText, getByRole } = await render(<Button label="Сохранить" onPress={onPress} />)

    expect(getByText('Сохранить')).toBeTruthy()
    await fireEvent.press(getByRole('button'))
    expect(onPress).toHaveBeenCalledTimes(1)
  })

  it.each(['primary', 'secondary', 'ghost', 'danger', 'outline', 'soft', 'danger-outline', 'tonal'] as const)(
    'renders variant "%s" with its label',
    async (variant) => {
      const { getByText } = await render(<Button label={`v-${variant}`} variant={variant} />)
      expect(getByText(`v-${variant}`)).toBeTruthy()
    },
  )

  it('marks the button disabled in accessibilityState when disabled', async () => {
    const { getByRole } = await render(<Button label="Готово" disabled />)
    const btn = getByRole('button')
    expect(btn.props.accessibilityState?.disabled).toBe(true)
    expect(btn.props.disabled).toBe(true)
  })

  it('announces expanded state only when `expanded` is set', async () => {
    const { getByRole, rerender } = await render(<Button label="Подробнее" />)
    expect(getByRole('button').props.accessibilityState).not.toHaveProperty('expanded')
    await rerender(<Button label="Подробнее" expanded={false} />)
    expect(getByRole('button').props.accessibilityState?.expanded).toBe(false)
    await rerender(<Button label="Свернуть" expanded />)
    expect(getByRole('button').props.accessibilityState?.expanded).toBe(true)
  })

  // #3687: на web загрузка блокирует нажатие, но не выключает элемент —
  // выключенная сфокусированная <button> теряет фокус на <body>. На native
  // RN Pressable переписывает accessibilityState.disabled пропом `disabled`,
  // поэтому там загрузка по-прежнему передаёт `disabled`.
  describe('while loading', () => {
    const originalOS = Platform.OS
    afterEach(() => {
      ;(Platform as { OS: string }).OS = originalOS
    })

    it('web: busy, ignores presses, keeps the element enabled', async () => {
      ;(Platform as { OS: string }).OS = 'web'
      const onPress = jest.fn()
      const { getByRole } = await render(<Button label="Отправка" loading onPress={onPress} />)
      const btn = getByRole('button')
      expect(btn.props.accessibilityState?.busy).toBe(true)
      expect(btn.props.disabled).toBeFalsy()
      await fireEvent.press(btn)
      expect(onPress).not.toHaveBeenCalled()
    })

    it('native: busy and disabled, so the real Pressable announces it unavailable', async () => {
      ;(Platform as { OS: string }).OS = 'ios'
      const onPress = jest.fn()
      const { getByRole } = await render(<Button label="Отправка" loading onPress={onPress} />)
      const btn = getByRole('button')
      expect(btn.props.accessibilityState?.busy).toBe(true)
      expect(btn.props.disabled).toBe(true)
      await fireEvent.press(btn)
      expect(onPress).not.toHaveBeenCalled()
    })
  })

  // Кнопка, которая при загрузке становилась шире на индикатор, перестраивала тесный ряд
  // группы в столбик (#5313): размер кнопки от загрузки не зависит.
  describe('loading keeps the button size', () => {
    type Json = { type: string; props: { style?: unknown }; children?: (Json | string)[] | null }
    const opacityOf = (node: { props: { style?: unknown } }) =>
      (StyleSheet.flatten(node.props.style as never) as { opacity?: number } | undefined)?.opacity
    /** Узел, внутри которого стоит индикатор загрузки, или `null`, если индикатора нет. */
    const spinnerHost = (node: Json | string | null): Json | null => {
      if (!node || typeof node === 'string') return null
      for (const child of node.children ?? []) {
        if (typeof child !== 'string' && child.type === 'ActivityIndicator') return node
        const found = spinnerHost(child)
        if (found) return found
      }
      return null
    }

    it('without an icon: the label keeps its place under the spinner', async () => {
      const { getByText, toJSON } = await render(<Button label="Удалить переписку" loading />)

      expect(opacityOf(getByText('Удалить переписку'))).toBe(0)
      expect(StyleSheet.flatten(spinnerHost(toJSON() as Json)?.props.style as never)).toMatchObject({
        position: 'absolute', left: 0, right: 0, pointerEvents: 'none',
      })
    })

    it('with an icon: the spinner covers the icon slot and the label stays readable', async () => {
      const { getByText, getByTestId, toJSON } = await render(
        <Button label="Экспорт" loading icon={<Text testID="icon">i</Text>} trailingIcon={<Text testID="chevron">›</Text>} />,
      )

      expect(opacityOf(getByText('Экспорт'))).toBeUndefined()
      // Иконка остаётся в дереве и держит ширину слота; замыкающая иконка видна как была.
      expect(opacityOf(getByTestId('icon').parent as never)).toBe(0)
      expect(opacityOf(getByTestId('chevron').parent as never)).toBeUndefined()
      expect(StyleSheet.flatten(spinnerHost(toJSON() as Json)?.props.style as never)).toMatchObject({ position: 'absolute' })
    })

    it('idle: no spinner and nothing hidden', async () => {
      const { getByText, toJSON } = await render(<Button label="Сохранить" />)

      expect(spinnerHost(toJSON() as Json)).toBeNull()
      expect(opacityOf(getByText('Сохранить'))).toBeUndefined()
    })
  })

  it('iconOnly: hides the visible label but keeps it as the accessible name', async () => {
    const { queryByText, getByLabelText } = await render(
      <Button
        label="Открыть карту"
        iconOnly
        icon={<Text>◎</Text>}
      />,
    )

    // Visible text label is not rendered...
    expect(queryByText('Открыть карту')).toBeNull()
    // ...but the icon is, and the label survives as accessibilityLabel.
    expect(getByLabelText('Открыть карту')).toBeTruthy()
  })

  it('renders a trailingIcon after the label, alongside a leading icon', async () => {
    const { getByTestId, getByText, toJSON } = await render(
      <Button
        label="Награды"
        // Distinct a11y name so the visible label text is unambiguous in the tree.
        accessibilityLabel="Открыть награды"
        icon={<Text testID="lead-icon">L</Text>}
        trailingIcon={<Text testID="trail-icon">T</Text>}
      />,
    )

    // Both icons and the label coexist (leading + trailing simultaneously).
    expect(getByTestId('lead-icon')).toBeTruthy()
    expect(getByTestId('trail-icon')).toBeTruthy()
    expect(getByText('Награды')).toBeTruthy()

    // Render order: leading icon -> label -> trailing icon.
    const json = JSON.stringify(toJSON())
    const iLead = json.indexOf('lead-icon')
    const iLabel = json.indexOf('Награды')
    const iTrail = json.indexOf('trail-icon')
    expect(iLead).toBeLessThan(iLabel)
    expect(iLabel).toBeLessThan(iTrail)
  })

  it('renders a trailingIcon even without a leading icon', async () => {
    const { getByTestId, getByText } = await render(
      <Button label="Дальше" trailingIcon={<Text testID="trail-icon">T</Text>} />,
    )
    expect(getByText('Дальше')).toBeTruthy()
    expect(getByTestId('trail-icon')).toBeTruthy()
  })

  it('trailingIcon does not alter the accessible name', async () => {
    const { getByRole } = await render(
      <Button label="Награды" trailingIcon={<Text testID="trail-icon">T</Text>} />,
    )
    expect(getByRole('button').props.accessibilityLabel).toBe('Награды')
  })

  it('iconOnly ignores trailingIcon (renders only the leading icon)', async () => {
    const { getByTestId, queryByTestId } = await render(
      <Button
        label="Открыть карту"
        iconOnly
        icon={<Text testID="lead-icon">L</Text>}
        trailingIcon={<Text testID="trail-icon">T</Text>}
      />,
    )
    expect(getByTestId('lead-icon')).toBeTruthy()
    expect(queryByTestId('trail-icon')).toBeNull()
  })

  it('does not render a trailing slot when trailingIcon is omitted', async () => {
    const { queryByTestId, getByText } = await render(
      <Button label="Сохранить" icon={<Text testID="lead-icon">L</Text>} />,
    )
    expect(getByText('Сохранить')).toBeTruthy()
    expect(queryByTestId('trail-icon')).toBeNull()
  })

  it('forwards ref to the underlying pressable (focus-trap contract)', async () => {
    const ref = createRef<View>()
    await render(<Button label="Отмена" ref={ref} />)
    // ConfirmDialog relies on this ref to drive focus-trap initialFocus.
    expect(ref.current).not.toBeNull()
  })

  it('wraps the full label inside a width-constrained button by default', async () => {
    const { getByText } = await render(<Button label="Вернуться к сохранённому маршруту" />)

    const label = getByText('Вернуться к сохранённому маршруту')
    expect(label.props.numberOfLines).toBeUndefined()
    expect(StyleSheet.flatten(label.props.style)).toMatchObject({ flexShrink: 1, minWidth: 0 })
    expect(StyleSheet.flatten(label.parent?.props.style)).toMatchObject({ flexShrink: 1, minWidth: 0 })
  })

  it('preserves the explicit line limit for compact controls', async () => {
    const { getByText } = await render(<Button label="Смотреть маршруты" labelNumberOfLines={2} />)

    expect(getByText('Смотреть маршруты').props.numberOfLines).toBe(2)
  })

  it('forwards accessibilityHint', async () => {
    const { getByRole } = await render(
      <Button label="Открыть чат" accessibilityHint="Откроется внешнее приложение" />,
    )
    expect(getByRole('button').props.accessibilityHint).toBe('Откроется внешнее приложение')
  })
})
