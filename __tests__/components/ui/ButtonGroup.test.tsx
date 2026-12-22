import { render } from '@testing-library/react-native'
import { PixelRatio, Pressable, StyleSheet, Text, type StyleProp, type ViewStyle } from 'react-native'

import Button from '@/components/ui/Button'
import ButtonGroup, { BUTTON_GROUP_MAX_ITEM_WIDTH, BUTTON_GROUP_MIN_ITEM_WIDTH } from '@/components/ui/ButtonGroup'
import IconButton from '@/components/ui/IconButton'

const flat = (style: StyleProp<ViewStyle>) => StyleSheet.flatten(style) as ViewStyle

// Ряд действий: кнопки в одну строку и компактные на любой ширине, а не столбиком
// во всю ширину — правило `docs/DESIGN_SYSTEM.md` → «Группа действий».
describe('ui/ButtonGroup', () => {
  // Пресет Jest отдаёт масштаб шрифта 2; ожидания ниже — для обычного масштаба.
  let fontScale: jest.SpyInstance
  beforeEach(() => { fontScale = jest.spyOn(PixelRatio, 'getFontScale').mockReturnValue(1) })
  afterEach(() => { fontScale.mockRestore() })

  it('lays the buttons out in one wrapping row, never a column', async () => {
    const { getByTestId } = await render(
      <ButtonGroup testID="group">
        <Button label="Отмена" variant="ghost" />
        <Button label="Сохранить" />
      </ButtonGroup>,
    )

    expect(flat(getByTestId('group').props.style)).toMatchObject({
      flexDirection: 'row',
      flexWrap: 'wrap',
      alignItems: 'stretch',
    })
  })

  it('shares the row equally, each button between a readable minimum and a cap that keeps desktop buttons compact', async () => {
    const { getByRole } = await render(
      <ButtonGroup>
        <Button label="Отмена" variant="ghost" />
        <Button label="Сохранить" />
      </ButtonGroup>,
    )

    for (const name of ['Отмена', 'Сохранить']) {
      const style = flat(getByRole('button', { name }).props.style)
      expect(style).toMatchObject({
        flexGrow: 1,
        flexShrink: 1,
        flexBasis: 0,
        maxWidth: BUTTON_GROUP_MAX_ITEM_WIDTH,
      })
      expect(style.minWidth).toBeGreaterThanOrEqual(BUTTON_GROUP_MIN_ITEM_WIDTH)
      expect(style.minWidth).toBeLessThan(BUTTON_GROUP_MAX_ITEM_WIDTH)
    }
  })

  // Доля ряда уже самого длинного слова рвала его посередине («Зарегистри-роваться»
  // в трети ряда телефона). Нижняя граница — слово, а не вся подпись: иначе две длинные
  // подписи не помещаются в ряд и снова встают столбиком.
  it('never lets a button get narrower than the longest word of its label', async () => {
    const { getByRole } = await render(
      <ButtonGroup>
        <Button label="Войти" variant="ghost" />
        <Button label="Зарегистрироваться" />
        <Button label="Организовать поездку с друзьями" icon={<Text>i</Text>} />
      </ButtonGroup>,
    )
    const minWidth = (name: string) => flat(getByRole('button', { name }).props.style).minWidth as number

    expect(minWidth('Войти')).toBe(BUTTON_GROUP_MIN_ITEM_WIDTH)
    // 18 знаков × 14 px × 0,62 + запас 3 + поля с рамкой 28.
    expect(minWidth('Зарегистрироваться')).toBe(Math.ceil(18 * 14 * 0.62) + 3 + 28)
    // Считается слово «Организовать» (12 знаков), а не вся подпись; иконка добавляет свой слот.
    expect(minWidth('Организовать поездку с друзьями')).toBe(Math.ceil(12 * 14 * 0.62) + 3 + 28 + 34)
    // Три таких кнопки помещаются в ряд 358 px только по словам: вся подпись третьей шире ряда.
    expect(minWidth('Организовать поездку с друзьями')).toBeLessThan(180)
  })

  // «Маршруты» полужирным 14 px — 78 px: средняя ширина знака давала 70 и рвала слово.
  it('counts wide letters and the system font scale into the lower bound', () => {
    const { estimateButtonMinWidth } = require('@/components/ui/buttonGroupLayout')
    expect(estimateButtonMinWidth({ label: 'Маршруты' })).toBeGreaterThanOrEqual(78 + 28)
    const regular = estimateButtonMinWidth({ label: 'Подтвердить' })
    fontScale.mockReturnValue(1.5)
    expect(estimateButtonMinWidth({ label: 'Подтвердить' })).toBeGreaterThan(regular * 1.3)
  })

  it('neutralises fullWidth: a full-width button would push its neighbour to the next line', async () => {
    const { getByRole } = await render(
      <ButtonGroup>
        <Button label="Отмена" variant="ghost" fullWidth />
        <Button label="Сохранить" fullWidth style={{ width: '100%' }} />
      </ButtonGroup>,
    )

    expect(flat(getByRole('button', { name: 'Отмена' }).props.style).width).toBe('auto')
    expect(flat(getByRole('button', { name: 'Сохранить' }).props.style).width).toBe('auto')
  })

  it('applies the compact size to buttons without their own size', async () => {
    const { getByText } = await render(
      <ButtonGroup>
        <Button label="Компактная" />
        <Button label="Обычная" size="md" />
      </ButtonGroup>,
    )

    expect(flat(getByText('Компактная').props.style).fontSize).toBe(14)
    expect(flat(getByText('Обычная').props.style).fontSize).toBe(16)
  })

  it('keeps icon-only buttons at their own size next to a stretched label button', async () => {
    const { getByRole } = await render(
      <ButtonGroup>
        <Button label="Сохранить" />
        <Button label="Ещё" icon={<Text>more</Text>} iconOnly />
        <IconButton label="Поделиться" icon={<Text>share</Text>} />
      </ButtonGroup>,
    )

    expect(flat(getByRole('button', { name: 'Сохранить' }).props.style).flexGrow).toBe(1)
    expect(flat(getByRole('button', { name: 'Ещё' }).props.style)).toMatchObject({ flexGrow: 0, flexShrink: 0 })
    expect(flat(getByRole('button', { name: 'Поделиться' }).props.style)).toMatchObject({ flexGrow: 0, flexShrink: 0 })
  })

  it('sizes buttons by their label without fill and pins the group to the chosen edge', async () => {
    const { getByRole, getByTestId } = await render(
      <ButtonGroup align="end" fill={false} testID="group">
        <Button label="Отмена" variant="ghost" />
        <Button label="Сохранить" />
      </ButtonGroup>,
    )

    expect(flat(getByTestId('group').props.style).justifyContent).toBe('flex-end')
    expect(flat(getByRole('button', { name: 'Сохранить' }).props.style)).toMatchObject({
      flexGrow: 0,
      flexBasis: 'auto',
    })
  })

  it('takes the full width of a centring parent so the shares are computed from a known width', async () => {
    const { getByTestId } = await render(
      <ButtonGroup align="center" testID="group">
        <Button label="Назад" variant="ghost" />
        <Button label="На главную" />
      </ButtonGroup>,
    )

    expect(flat(getByTestId('group').props.style)).toMatchObject({ alignSelf: 'stretch', justifyContent: 'center' })
  })

  it('keeps a style function of a custom pressable child working', async () => {
    const { getByTestId } = await render(
      <ButtonGroup>
        <Button label="Сохранить" />
        <Pressable testID="custom" style={({ pressed }) => [{ opacity: pressed ? 0.5 : 1 }]} />
      </ButtonGroup>,
    )

    expect(flat(getByTestId('custom').props.style)).toMatchObject({ opacity: 1, flexGrow: 1, flexBasis: 0 })
  })

  it('lays out buttons inside a fragment as its own items', async () => {
    const editing = true
    const consoleError = jest.spyOn(console, 'error').mockImplementation(() => {})
    const { getAllByRole, getByRole } = await render(
      <ButtonGroup>
        {editing && (
          <>
            <Button label="Отмена" variant="ghost" />
            <Button label="Сохранить" />
          </>
        )}
        <Button label="Удалить" variant="danger" />
      </ButtonGroup>,
    )

    expect(getAllByRole('button')).toHaveLength(3)
    expect(flat(getByRole('button', { name: 'Отмена' }).props.style).flexGrow).toBe(1)
    // Ключи детей фрагмента не совпадают с ключами его соседей («two children with the same key»).
    expect(consoleError).not.toHaveBeenCalled()
    consoleError.mockRestore()
  })

  it('skips conditional children and renders nothing for an empty group', async () => {
    const showDelete = false
    const { getAllByRole, toJSON } = await render(
      <ButtonGroup>
        {showDelete && <Button label="Удалить" variant="danger" />}
        <Button label="Сохранить" />
      </ButtonGroup>,
    )
    expect(getAllByRole('button')).toHaveLength(1)
    expect(toJSON()).not.toBeNull()

    const empty = await render(<ButtonGroup>{showDelete && <Button label="Удалить" />}</ButtonGroup>)
    expect(empty.toJSON()).toBeNull()
  })
})
