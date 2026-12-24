import { Platform, StyleSheet, useWindowDimensions } from 'react-native'
import { render, fireEvent, waitFor } from '@testing-library/react-native'
import MiniCalendar from '@/components/calendar/MiniCalendar'
import { formatDate } from '@/i18n/format'
import type { TravelStatusEntry } from '@/stores/travelStatusStore'
import { buildTravelMonthFallbackDate } from '@/utils/travelCalendarDate'

// --- mocks ---
jest.mock('@/hooks/useTheme', () => ({
  useThemedColors: () => ({
    surface: '#ffffff',
    background: '#f8f9fa',
    backgroundSecondary: '#f1f5f9',
    text: '#1a202c',
    textMuted: '#94a3b8',
    textSecondary: '#64748b',
    primary: '#3b82f6',
    primaryLight: '#eff6ff',
    border: '#e2e8f0',
    borderLight: '#f1f5f9',
    danger: '#ef4444',
  }),
}))

jest.mock('@/constants/designSystem', () => ({
  DESIGN_TOKENS: {
    radii: { sm: 4, md: 8, lg: 12, xl: 16, pill: 999 },
    spacing: { xs: 4, sm: 8, md: 16, lg: 24 },
  },
}))

jest.mock('@/styles/globalFocus', () => ({
  globalFocusStyles: { focusable: {} },
}))

jest.mock('@/stores/travelStatusStore', () => {
  const actual = jest.requireActual('@/stores/travelStatusStore')
  return {
    ...actual,
    useTravelStatusStore: jest.fn(),
  }
})

// Feather icon stub
jest.mock('@expo/vector-icons/Feather', () => {
  const { View } = require('react-native')
  return ({ name, testID }: { name: string; testID?: string }) => (
    <View testID={testID ?? `feather-${name}`} />
  )
})

// ---- helpers ----
const makeEntry = (plannedDate: string, id = 1): TravelStatusEntry => ({
  id,
  type: 'travel',
  title: `Trip ${id}`,
  url: `/travels/${id}`,
  status: 'planned',
  plannedDate,
  addedAt: Date.now(),
})

const formatDayMonth = (year: number, monthIndex: number, day: number) =>
  formatDate(new Date(year, monthIndex, day), { day: 'numeric', month: 'long' })

// ---- tests ----
describe('MiniCalendar', () => {
  describe('рендер заголовка', () => {
    it('показывает название текущего месяца и год', async () => {
      const today = new Date()
      const MONTHS = [
        'Январь', 'Февраль', 'Март', 'Апрель',
        'Май', 'Июнь', 'Июль', 'Август',
        'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь',
      ]
      const { getByText } = await render(<MiniCalendar entries={[]} />)
      expect(getByText(`${MONTHS[today.getMonth()]} ${today.getFullYear()}`)).toBeTruthy()
    })

    it('рендерит кнопки навигации по месяцам', async () => {
      const { getByLabelText } = await render(<MiniCalendar entries={[]} />)
      expect(getByLabelText('Предыдущий месяц')).toBeTruthy()
      expect(getByLabelText('Следующий месяц')).toBeTruthy()
    })

    it('gives both navigation targets 44dp without shrinking day targets', async () => {
      const now = new Date()
      const view = await render(<MiniCalendar entries={[]} />)
      for (const label of ['Предыдущий месяц', 'Следующий месяц']) {
        expect(StyleSheet.flatten(view.getByLabelText(label).props.style)).toMatchObject({ minWidth: 44, minHeight: 44 })
      }
      expect(StyleSheet.flatten(view.getByLabelText(formatDayMonth(now.getFullYear(), now.getMonth(), 1)).props.style))
        .toMatchObject({ width: 44, height: 44 })
    })

    it.each([[320, 320], [390, 390], [1440, 360]])('fits seven independent 44dp day targets at viewport %i (#4645)', async (viewportWidth, paneWidth) => {
      const dimensions = jest.mocked(useWindowDimensions)
      const originalDimensions = dimensions.getMockImplementation()!
      dimensions.mockReturnValue({
        width: viewportWidth, height: 844, scale: 1, fontScale: 1,
      })
      try {
        const { getByTestId, getByText } = await render(<MiniCalendar entries={[]} focusDate="2027-01-01" />)
        const day = getByTestId('mini-calendar-day-2027-01-15')
        const ancestors = []
        for (let node = day.parent; node; node = node.parent) {
          ancestors.push(StyleSheet.flatten(node.props.style))
        }
        const cell = ancestors.find(style => style?.width === `${100 / 7}%`)
        const grid = ancestors.find(style => style?.flexWrap === 'wrap')
        const container = ancestors.find(style => style?.marginHorizontal !== undefined && style?.borderWidth === 1)
        expect(cell).toBeDefined()
        expect(grid).toBeDefined()
        expect(container).toBeDefined()
        const usableWidth = paneWidth - 2 * (container.marginHorizontal + container.borderWidth + grid.paddingHorizontal)
        expect(usableWidth / 7).toBeGreaterThanOrEqual(44)
        expect(StyleSheet.flatten(day.props.style)).toMatchObject({ width: 44, height: 44 })
        expect(StyleSheet.flatten(getByText('Пн').parent?.props.style).paddingHorizontal).toBe(grid.paddingHorizontal)
        if (viewportWidth >= 390) {
          expect(container.marginHorizontal).toBe(16)
          expect(grid.paddingHorizontal).toBe(8)
        }
      } finally {
        dimensions.mockImplementation(originalDimensions)
      }
    })

    it('рендерит строку с названиями дней недели (Пн–Вс)', async () => {
      const { getByText } = await render(<MiniCalendar entries={[]} />)
      for (const day of ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс']) {
        expect(getByText(day)).toBeTruthy()
      }
    })
  })

  it('jumps to the present month in one action without changing the selected date', async () => {
    const now = new Date()
    const onMonthChange = jest.fn(), onDayPress = jest.fn()
    const view = await render(<MiniCalendar entries={[makeEntry('2020-01-15')]} focusDate="2020-01-15" selectedDate="2020-01-15" onDayPress={onDayPress} onMonthChange={onMonthChange} showTodayAction />)
    await fireEvent.press(view.getByTestId('calendar-current-month'))
    expect(onMonthChange).toHaveBeenCalledTimes(1)
    expect(onMonthChange).toHaveBeenCalledWith(`${now.getFullYear()}-${String(now.getMonth()+1).padStart(2, '0')}`)
    expect(view.getByTestId(`mini-calendar-day-${now.getFullYear()}-${String(now.getMonth()+1).padStart(2, '0')}-01`)).toBeTruthy()
    expect(onDayPress).not.toHaveBeenCalled()
  })

  describe('навигация по месяцам', () => {
    it('переходит на следующий месяц при нажатии «Следующий месяц»', async () => {
      const MONTHS = [
        'Январь', 'Февраль', 'Март', 'Апрель',
        'Май', 'Июнь', 'Июль', 'Август',
        'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь',
      ]
      const today = new Date()
      const nextMonth = new Date(today.getFullYear(), today.getMonth() + 1, 1)
      const expectedTitle = `${MONTHS[nextMonth.getMonth()]} ${nextMonth.getFullYear()}`

      const { getByLabelText, getByText } = await render(<MiniCalendar entries={[]} />)
      await fireEvent.press(getByLabelText('Следующий месяц'))
      expect(getByText(expectedTitle)).toBeTruthy()
    })

    it('переходит на предыдущий месяц при нажатии «Предыдущий месяц»', async () => {
      const MONTHS = [
        'Январь', 'Февраль', 'Март', 'Апрель',
        'Май', 'Июнь', 'Июль', 'Август',
        'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь',
      ]
      const today = new Date()
      const prevMonth = new Date(today.getFullYear(), today.getMonth() - 1, 1)
      const expectedTitle = `${MONTHS[prevMonth.getMonth()]} ${prevMonth.getFullYear()}`

      const { getByLabelText, getByText } = await render(<MiniCalendar entries={[]} />)
      await fireEvent.press(getByLabelText('Предыдущий месяц'))
      expect(getByText(expectedTitle)).toBeTruthy()
    })

    it('переходит через граничный месяц: декабрь → январь следующего года', async () => {
      const { getByLabelText, getByText } = await render(<MiniCalendar entries={[]} />)
      // Navigate to December of current year
      const today = new Date()
      const monthsToEnd = 11 - today.getMonth() // months until December
      for (let i = 0; i < monthsToEnd; i++) {
        await fireEvent.press(getByLabelText('Следующий месяц'))
      }
      // Now click next to go to January of next year
      await fireEvent.press(getByLabelText('Следующий месяц'))
      expect(getByText(`Январь ${today.getFullYear() + 1}`)).toBeTruthy()
    })

    it('переходит через граничный месяц: январь → декабрь предыдущего года', async () => {
      const { getByLabelText, getByText } = await render(<MiniCalendar entries={[]} />)
      const today = new Date()
      // Navigate to January of current year
      const monthsToStart = today.getMonth() // months back to January
      for (let i = 0; i < monthsToStart; i++) {
        await fireEvent.press(getByLabelText('Предыдущий месяц'))
      }
      // Now click prev to go to December of prev year
      await fireEvent.press(getByLabelText('Предыдущий месяц'))
      expect(getByText(`Декабрь ${today.getFullYear() - 1}`)).toBeTruthy()
    })

    // #4100: экран календаря пишет листнутый месяц в адрес; смена focusDate
    // (в том числе пришедшая из адреса) колбэк не вызывает — иначе цикл записи.
    it('сообщает листнутый стрелкой месяц через onMonthChange, включая смену года', async () => {
      const onMonthChange = jest.fn()
      const { getByLabelText, rerender } = await render(
        <MiniCalendar entries={[]} focusDate="2026-12-01" onMonthChange={onMonthChange} />
      )
      expect(onMonthChange).not.toHaveBeenCalled()

      await fireEvent.press(getByLabelText('Следующий месяц'))
      expect(onMonthChange.mock.calls).toEqual([['2027-01']])

      await rerender(<MiniCalendar entries={[]} focusDate="2027-01-01" onMonthChange={onMonthChange} />)
      expect(onMonthChange).toHaveBeenCalledTimes(1)
      await fireEvent.press(getByLabelText('Предыдущий месяц'))
      await fireEvent.press(getByLabelText('Предыдущий месяц'))
      expect(onMonthChange.mock.calls).toEqual([['2027-01'], ['2026-12'], ['2026-11']])
    })
  })

  describe('сетка дней', () => {
    it('рендерит корректное количество дней в May 2026 (31 день)', async () => {
      const { getAllByRole } = await render(<MiniCalendar entries={[]} focusDate="2026-05-01" />)
      // Day buttons are rendered as buttons in the grid
      const buttons = getAllByRole('button')
      // Filter out nav buttons (Предыдущий/Следующий месяц)
      const dayButtons = buttons.filter((b) => {
        const label = b.props.accessibilityLabel ?? ''
        return !label.includes('месяц')
      })
      expect(dayButtons.length).toBe(31)
    })

    it('день 1 рендерится как кнопка с правильным accessibilityLabel', async () => {
      const { getByLabelText } = await render(<MiniCalendar entries={[]} />)
      // May 2026 - current date context
      const today = new Date()
      const label = formatDayMonth(today.getFullYear(), today.getMonth(), 1)
      expect(getByLabelText(label)).toBeTruthy()
    })
  })

  describe('отмеченные дни (entries)', () => {
    it('добавляет «, есть поездки» к label дня с planned поездкой', async () => {
      const today = new Date()
      const year = today.getFullYear()
      const month = String(today.getMonth() + 1).padStart(2, '0')
      const day = '15'
      const plannedDate = `${year}-${month}-${day}`
      const { getByLabelText } = await render(
        <MiniCalendar entries={[makeEntry(plannedDate)]} />
      )
      expect(
        getByLabelText(`${formatDayMonth(year, today.getMonth(), Number(day))}, есть поездки`)
      ).toBeTruthy()
    })

    it('не отмечает дни из других месяцев', async () => {
      // Current month entry in the next month
      const today = new Date()
      const nextMonth = new Date(today.getFullYear(), today.getMonth() + 1, 15)
      const plannedDate = `${nextMonth.getFullYear()}-${String(nextMonth.getMonth() + 1).padStart(2, '0')}-15`
      const { queryByLabelText } = await render(
        <MiniCalendar entries={[makeEntry(plannedDate)]} />
      )
      // The day 15 in current month should NOT have "есть поездки"
      expect(
        queryByLabelText(`${formatDayMonth(today.getFullYear(), today.getMonth(), 15)}, есть поездки`)
      ).toBeNull()
    })

    it('не отмечает невозможную дату после Date-нормализации', async () => {
      const today = new Date()
      const invalidEntry: TravelStatusEntry = {
        id: 4,
        type: 'travel',
        title: 'Invalid date',
        url: '/travels/4',
        status: 'planned',
        plannedDate: `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-32`,
        addedAt: Date.now(),
      }
      const { queryByLabelText } = await render(<MiniCalendar entries={[invalidEntry]} />)
      expect(
        queryByLabelText(`${formatDayMonth(today.getFullYear(), today.getMonth(), 1)}, есть поездки`),
      ).toBeNull()
    })

    it('не отмечает дни для visited/wishlist записей (без plannedDate)', async () => {
      const today = new Date()
      const visitedEntry: TravelStatusEntry = {
        id: 2,
        type: 'travel',
        title: 'Visited trip',
        url: '/travels/2',
        status: 'visited',
        addedAt: Date.now(),
        // no plannedDate
      }
      const { queryByLabelText } = await render(
        <MiniCalendar entries={[visitedEntry]} />
      )
      // No day should have "есть поездки" label
      const daysInCurrentMonth = new Date(today.getFullYear(), today.getMonth() + 1, 0).getDate()
      for (let d = 1; d <= daysInCurrentMonth; d++) {
        expect(
          queryByLabelText(`${formatDayMonth(today.getFullYear(), today.getMonth(), d)}, есть поездки`)
        ).toBeNull()
      }
    })

    it('отмечает visitedDate и wishlistDate как календарные даты', async () => {
      const today = new Date()
      const year = today.getFullYear()
      const month = String(today.getMonth() + 1).padStart(2, '0')
      const entries: TravelStatusEntry[] = [
        {
          id: 5,
          type: 'travel',
          title: 'Visited trip',
          url: '/travels/5',
          status: 'visited',
          visitedDate: `${year}-${month}-08`,
          addedAt: Date.now(),
        },
        {
          id: 6,
          type: 'travel',
          title: 'Wishlist trip',
          url: '/travels/6',
          status: 'wishlist',
          wishlistDate: `${year}-${month}-18`,
          addedAt: Date.now(),
        },
      ]
      const { getByLabelText } = await render(<MiniCalendar entries={entries} />)
      expect(getByLabelText(`${formatDayMonth(year, today.getMonth(), 8)}, есть поездки`)).toBeTruthy()
      expect(getByLabelText(`${formatDayMonth(year, today.getMonth(), 18)}, есть поездки`)).toBeTruthy()
    })

    it('отмечает посещённое путешествие по fallback-дате, если указаны только год и месяц', async () => {
      const today = new Date()
      const year = today.getFullYear()
      const MONTHS = [
        'Январь', 'Февраль', 'Март', 'Апрель',
        'Май', 'Июнь', 'Июль', 'Август',
        'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь',
      ]
      const travelId = 7
      const fallbackDate = buildTravelMonthFallbackDate({
        year: String(year),
        monthName: MONTHS[today.getMonth()],
        seed: travelId,
      })
      const fallbackDay = fallbackDate ? Number(fallbackDate.slice(-2)) : null
      const entry: TravelStatusEntry = {
        id: travelId,
        type: 'travel',
        title: 'Visited trip by month',
        url: `/travels/${travelId}`,
        status: 'visited',
        travelYear: String(year),
        travelMonthName: MONTHS[today.getMonth()],
        addedAt: Date.now(),
      }

      const { getByLabelText } = await render(<MiniCalendar entries={[entry]} />)

      expect(fallbackDay).not.toBeNull()
      expect(
        getByLabelText(`${formatDayMonth(year, today.getMonth(), fallbackDay!)}, есть поездки`),
      ).toBeTruthy()
    })

    it('открывает месяц с поездкой по focusDate, чтобы были видны точки старых лет', async () => {
      const entry: TravelStatusEntry = {
        id: 202001,
        type: 'travel',
        title: 'Visited trip in 2020',
        url: '/travels/202001',
        status: 'visited',
        travelYear: '2020',
        travelMonthName: 'Январь',
        addedAt: Date.now(),
      }
      const fallbackDate = buildTravelMonthFallbackDate({
        year: '2020',
        monthName: 'Январь',
        seed: entry.id,
      })
      const fallbackDay = fallbackDate ? Number(fallbackDate.slice(-2)) : null

      const { getByText, getByLabelText } = await render(
        <MiniCalendar entries={[entry]} focusDate={fallbackDate} />
      )

      await waitFor(() => expect(getByText('Январь 2020')).toBeTruthy())
      expect(fallbackDay).not.toBeNull()
      expect(getByLabelText(`${formatDayMonth(2020, 0, fallbackDay!)}, есть поездки`)).toBeTruthy()
    })
  })

  describe('выбор дня (selectedDate)', () => {
    it('вызывает onDayPress с корректной датой при нажатии на день', async () => {
      const onDayPress = jest.fn()
      const today = new Date()
      const year = today.getFullYear()
      const month = String(today.getMonth() + 1).padStart(2, '0')
      const { getByLabelText } = await render(
        <MiniCalendar entries={[]} onDayPress={onDayPress} />
      )
      await fireEvent.press(getByLabelText(formatDayMonth(year, today.getMonth(), 10)))
      expect(onDayPress).toHaveBeenCalledWith(`${year}-${month}-10`)
    })

    it('отмечает выбранный день (accessibilityState.selected = true)', async () => {
      const today = new Date()
      const year = today.getFullYear()
      const month = String(today.getMonth() + 1).padStart(2, '0')
      const selectedDate = `${year}-${month}-10`
      const { getByLabelText } = await render(
        <MiniCalendar entries={[]} selectedDate={selectedDate} />
      )
      const dayBtn = getByLabelText(formatDayMonth(year, today.getMonth(), 10))
      expect(dayBtn.props.accessibilityState?.selected).toBe(true)
    })

    it('не вызывает onDayPress если он не передан', async () => {
      const today = new Date()
      const { getByLabelText } = await render(<MiniCalendar entries={[]} />)
      await expect(
        fireEvent.press(getByLabelText(formatDayMonth(today.getFullYear(), today.getMonth(), 5)))
      ).resolves.toBeUndefined()
    })
  })

  describe('рендер с пустым списком entries', () => {
    it('рендерится без ошибок при entries=[]', async () => {
      await expect(render(<MiniCalendar entries={[]} />)).resolves.toBeDefined()
    })
  })

  describe('множество поездок в одном месяце', () => {
    it('корректно обрабатывает несколько записей', async () => {
      const today = new Date()
      const year = today.getFullYear()
      const month = String(today.getMonth() + 1).padStart(2, '0')
      const entries = [
        makeEntry(`${year}-${month}-05`, 1),
        makeEntry(`${year}-${month}-10`, 2),
        makeEntry(`${year}-${month}-20`, 3),
      ]
      const { getByLabelText } = await render(<MiniCalendar entries={entries} />)
      expect(getByLabelText(`${formatDayMonth(year, today.getMonth(), 5)}, есть поездки`)).toBeTruthy()
      expect(getByLabelText(`${formatDayMonth(year, today.getMonth(), 10)}, есть поездки`)).toBeTruthy()
      expect(getByLabelText(`${formatDayMonth(year, today.getMonth(), 20)}, есть поездки`)).toBeTruthy()
    })
  })
})


it('moves web focus by day without selecting, with a single day tab stop (#4099)', async () => {
  const previous = Platform.OS
  Object.defineProperty(Platform, 'OS', { configurable: true, value: 'web' })
  const focus = jest.fn()
  const lookup = jest.spyOn(document, 'getElementById').mockImplementation(id =>
    id === 'mini-calendar-day-2027-01-16' ? { focus } as unknown as HTMLElement : null)
  try {
    const onDayPress = jest.fn()
    const { getByTestId } = await render(<MiniCalendar keyboardNavigation entries={[]} onDayPress={onDayPress} focusDate="2027-01-01" selectedDate="2027-01-15" />)
    const fifteenth = getByTestId('mini-calendar-day-2027-01-15')
    const sixteenth = getByTestId('mini-calendar-day-2027-01-16')
    expect(fifteenth.props.tabIndex).toBe(0)
    expect(sixteenth.props.tabIndex).toBe(-1)
    expect(fifteenth.props['aria-pressed']).toBe(true)
    await fireEvent(fifteenth, 'keyDown', { key: 'ArrowRight', preventDefault: jest.fn() })
    expect(focus).toHaveBeenCalledTimes(1)
    expect(onDayPress).not.toHaveBeenCalled()
  } finally {
    lookup.mockRestore()
    Object.defineProperty(Platform, 'OS', { configurable: true, value: previous })
  }
})
