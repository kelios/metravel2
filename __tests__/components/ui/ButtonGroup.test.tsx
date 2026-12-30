import type { ComponentProps } from 'react'
import { act, render } from '@testing-library/react-native'
import { AccessibilityInfo, Dimensions, PixelRatio, Platform, Pressable, StyleSheet, Text, type StyleProp, type ViewStyle } from 'react-native'

import { HeroBanner } from '@/components/about/HeroBanner'
import Button from '@/components/ui/Button'
import ButtonGroup from '@/components/ui/ButtonGroup'
import { BUTTON_GROUP_MAX_ITEM_WIDTH, BUTTON_GROUP_MIN_ITEM_WIDTH } from '@/components/ui/buttonGroupLayout'
import { BUTTON_MIN_TARGET } from '@/components/ui/buttonGroupLayout'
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

  it('shares the row equally: a touch-target floor, a word-wide minimum and a cap that keeps desktop buttons compact', async () => {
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
        maxWidth: BUTTON_GROUP_MAX_ITEM_WIDTH,
      })
      expect(style.flexBasis).toBeGreaterThanOrEqual(BUTTON_MIN_TARGET)
      expect(style.minWidth).toBeGreaterThan(BUTTON_MIN_TARGET)
      expect(style.minWidth).toBeLessThan(BUTTON_GROUP_MAX_ITEM_WIDTH / 2)
    }
    expect(flat(getByRole('button', { name: 'Сохранить' }).props.style).flexBasis)
      .toBe(flat(getByRole('button', { name: 'Отмена' }).props.style).flexBasis)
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
    // Настоящая ширина слова полужирным 14 px (SF, замер с прода) + поля группы 8 + рамка 1.
    const real = (word: number) => word + 16 + 2

    expect(minWidth('Войти')).toBeGreaterThanOrEqual(real(42.7))
    expect(minWidth('Зарегистрироваться')).toBeGreaterThanOrEqual(real(146.1))
    // Считается слово «Организовать» (12 знаков), а не вся подпись; иконка добавляет свой слот.
    expect(minWidth('Организовать поездку с друзьями')).toBeLessThan(180)
    expect(minWidth('Организовать поездку с друзьями')).toBeGreaterThan(minWidth('Войти') + 34)
  })

  // #5313, приёмка первого захода: оценка по общему коэффициенту давала «Зарегистрироваться»
  // 188 px при настоящих 173, пара с «Войти» (96) не помещалась в карточку телефона и
  // вставала столбиком на 320, 360 и 390. Запас оценки — не больше 7 % ширины слова.
  it('keeps the word estimate tight enough for a pair to share a phone row', async () => {
    const { getByRole } = await render(
      <ButtonGroup>
        <Button label="Зарегистрироваться" variant="outline" />
        <Button label="Войти" />
      </ButtonGroup>,
    )
    const minWidth = (name: string) => flat(getByRole('button', { name }).props.style).minWidth as number
    const gap = 8

    expect(minWidth('Зарегистрироваться')).toBeLessThanOrEqual(Math.ceil(146.1 * 1.07) + 16 + 4 + 2)
    // Гейт квеста на телефоне 320: ряд 246 px; заглушка «Создать маршрут» на Android 320: 272.
    expect(minWidth('Зарегистрироваться') + gap + minWidth('Войти')).toBeLessThanOrEqual(246)
  })

  it('gives sm buttons of a filling group the compact side padding and leaves other sizes alone', async () => {
    const { getByRole } = await render(
      <ButtonGroup>
        <Button label="Отмена" variant="ghost" />
        <Button label="Сохранить" size="md" />
      </ButtonGroup>,
    )

    expect(flat(getByRole('button', { name: 'Отмена' }).props.style)).toMatchObject({ paddingLeft: 8, paddingRight: 8 })
    const md = flat(getByRole('button', { name: 'Сохранить' }).props.style)
    expect(md.paddingLeft).toBeUndefined()
    expect(md.paddingHorizontal).toBe(24)

    const byLabel = await render(
      <ButtonGroup fill={false}>
        <Button label="Назад" variant="ghost" />
        <Button label="Далее" />
      </ButtonGroup>,
    )
    expect(flat(byLabel.getByRole('button', { name: 'Далее' }).props.style).paddingLeft).toBeUndefined()
  })

  it('keeps the 96 px floor for groups of four and more actions', async () => {
    const { getByRole } = await render(
      <ButtonGroup>
        <Button label="Да" />
        <Button label="Нет" />
        <Button label="Позже" />
        <Button label="Никогда" />
      </ButtonGroup>,
    )

    expect(flat(getByRole('button', { name: 'Да' }).props.style).flexBasis).toBe(BUTTON_GROUP_MIN_ITEM_WIDTH)
  })

  // «Маршруты» полужирным 14 px — 76 px: средняя ширина знака давала 70 и рвала слово.
  it('counts glyph widths, unbreakable spaces and the system font scale into the lower bound', () => {
    const { buttonGroupItemStyle } = require('@/components/ui/buttonGroupLayout')
    const minWidth = (label: string) =>
      buttonGroupItemStyle({ label }, 2, true).minWidth as number

    expect(minWidth('Маршруты')).toBeGreaterThanOrEqual(76.1 + 16 + 2)
    // Неразрывный пробел строку не переносит: «10 км» — одно слово.
    expect(minWidth('До 10\u00A0км')).toBeGreaterThan(minWidth('До 10 км'))
    // Апостроф и неразрывный пробел узкие: их ширина не берётся как у незнакомого знака.
    expect(minWidth('аб’яву')).toBe(minWidth("аб'яву"))
    expect(minWidth('10\u00A0км')).toBeLessThan(minWidth('10жкм'))
    // Косая черта переносит, но остаётся в конце своего слова.
    expect(minWidth('GPX/KML')).toBeLessThan(minWidth('GPXKML'))
    expect(minWidth('GPX/KML')).toBeGreaterThan(minWidth('GPX'))
    // Незнакомый знак считается самым широким.
    expect(minWidth('日本語')).toBeGreaterThan(minWidth('жжж'))

    // #5348 changes the web row only; keep the native basis from #5313.
    expect(buttonGroupItemStyle({ label: 'Удалить все мои путешествия' }, 2, true).flexBasis).toBe(BUTTON_MIN_TARGET)

    const regular = minWidth('Подтвердить')
    fontScale.mockReturnValue(1.5)
    expect(minWidth('Подтвердить')).toBeGreaterThan(regular * 1.3)
  })

  it('leaves the minimum to the browser on web: min-content is exact and known before hydration', () => {
    const { buttonGroupItemStyle } = require('@/components/ui/buttonGroupLayout')
    const { Platform } = require('react-native')
    const os = Platform.OS
    Platform.OS = 'web'
    try {
      const registered = buttonGroupItemStyle({ label: 'Зарегистрироваться' }, 2, true)
      expect(registered).toMatchObject({
        minWidth: 'min-content',
        paddingLeft: 8,
        paddingRight: 8,
      })
      expect(registered.flexBasis).toBeGreaterThan(BUTTON_MIN_TARGET)
      const width = (label: string, icon = false) => buttonGroupItemStyle({ label, ...(icon ? {icon: true} : {}) }, 2, true).flexBasis as number
      expect(width('Удалить все мои путешествия')).toBeGreaterThan(width('Удалить переписку'))
      expect(width('Usuń wszystkie punkty')).toBeGreaterThan(width('Anuluj'))
      expect(width('Удалить все мои путешествия') + 8 + width('Удалить переписку')).toBeLessThanOrEqual(252)
      expect(width('Usuń wszystkie punkty') + 8 + width('Anuluj')).toBeLessThanOrEqual(252)
      expect(buttonGroupItemStyle({}, 2, false)).toEqual({
        flexBasis: BUTTON_MIN_TARGET,
        minWidth: BUTTON_MIN_TARGET,
      })
      expect(buttonGroupItemStyle({ groupLabel: 'Смотреть маршруты', groupFontSize: 15 }, 2, false)).toEqual({
        flexBasis: BUTTON_MIN_TARGET,
        minWidth: BUTTON_MIN_TARGET,
      })
    } finally {
      Platform.OS = os
    }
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

    // Обёртка без `groupLabel`: на native её минимум — 96, поля группа не трогает.
    const custom = flat(getByTestId('custom').props.style)
    expect(custom).toMatchObject({ opacity: 1, flexGrow: 1, flexBasis: BUTTON_MIN_TARGET, minWidth: BUTTON_GROUP_MIN_ITEM_WIDTH })
    expect(custom.paddingLeft).toBeUndefined()
  })

  it('reflows an already mounted iOS link pair on Dynamic Type changes in both directions', async () => {
    const original = Dimensions.get('window')
    const ui = await render(<HeroBanner isWide={false} />)
    const width = (name: string) => flat(ui.getByRole('link', { name }).props.style).minWidth as number
    const total = () => width('Смотреть маршруты') + 8 + width('Открыть карту')
    // 375 pt minus page insets (2 × 16) and banner padding + borders (2 × 25).
    const available = 375 - 2 * (16 + 25)
    const initial = total()
    const changeScale = async (value: number) => {
      fontScale.mockReturnValue(value)
      await act(async () => { Dimensions.set({ window: { ...original, fontScale: value } }) })
    }
    try {
      expect(initial).toBeLessThanOrEqual(available)
      await changeScale(1.786)
      expect(total()).toBeGreaterThan(available)
      await changeScale(1)
      expect(total()).toBe(initial)
    } finally {
      await ui.unmount()
      Dimensions.set({ window: original })
    }
  })

  it('keeps the most recent bold text event even when the initial iOS query resolves late', async () => {
    let finish!: (value: boolean) => void
    let notify!: (value: boolean) => void
    const { isBoldTextEnabled, addEventListener } = AccessibilityInfo
    AccessibilityInfo.isBoldTextEnabled = () => new Promise(resolve => { finish = resolve })
    AccessibilityInfo.addEventListener = (name, listener) => {
      if (name === 'boldTextChanged') notify = listener as typeof notify
      return { remove: jest.fn() }
    }
    try {
      const ui = await render(<ButtonGroup><Button testID="register" label="Зарегистрироваться" /><Button label="Войти" /></ButtonGroup>)
      const width = () => flat(ui.getByTestId('register').props.style).minWidth as number
      const regular = width()
      await act(async () => { notify(true) })
      expect(width()).toBeGreaterThan(regular)
      expect(width()).toBeGreaterThanOrEqual(155 + 16 + 2)
      await act(async () => { finish(false) })
      expect(width()).toBeGreaterThan(regular)
      await act(async () => { notify(false) })
      expect(width()).toBe(regular)
    } finally {
      Object.assign(AccessibilityInfo, { isBoldTextEnabled, addEventListener })
    }
  })

  it('sizes a wrapper from groupLabel at font scale 1.3 and widens iOS bold text', async () => {
    const { buttonGroupItemStyle, IOS_BOLD_TEXT_WIDTH_FACTOR } = require('@/components/ui/buttonGroupLayout')
    fontScale.mockReturnValue(1.3)
    const scaled = buttonGroupItemStyle(
      { groupLabel: 'Смотреть маршруты', groupFontSize: 15 },
      2,
      false,
    ).minWidth as number
    expect(scaled).toBeGreaterThan(BUTTON_GROUP_MIN_ITEM_WIDTH)
    fontScale.mockReturnValue(1)
    const atOne = buttonGroupItemStyle(
      { groupLabel: 'Смотреть маршруты', groupFontSize: 15 },
      2,
      false,
    ).minWidth as number
    fontScale.mockReturnValue(1.3)
    expect(scaled).toBeGreaterThan(atOne)

    const linkProps = {
      testID: 'link',
      groupLabel: 'Смотреть маршруты',
      groupFontSize: 15,
    } as ComponentProps<typeof Pressable>
    const { getByTestId } = await render(
      <ButtonGroup>
        <Pressable {...linkProps} />
        <Pressable {...({ groupLabel: 'Открыть карту', groupFontSize: 15 } as ComponentProps<typeof Pressable>)} />
      </ButtonGroup>,
    )
    expect(flat(getByTestId('link').props.style).minWidth).toBeGreaterThan(BUTTON_GROUP_MIN_ITEM_WIDTH)

    fontScale.mockReturnValue(1)
    const regular = buttonGroupItemStyle({ label: 'Зарегистрироваться' }, 2, true).minWidth as number
    const bold = buttonGroupItemStyle({ label: 'Зарегистрироваться' }, 2, true, 'sm', true).minWidth as number
    expect(IOS_BOLD_TEXT_WIDTH_FACTOR).toBeGreaterThanOrEqual(155 / 153)
    expect(bold).toBeGreaterThan(regular)
    const os = Platform.OS
    Platform.OS = 'android'
    try {
      expect(buttonGroupItemStyle({ label: 'Зарегистрироваться' }, 2, true, 'sm', true).minWidth).toBe(regular)
    } finally {
      Platform.OS = os
    }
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
