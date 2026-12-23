import { act, render, fireEvent } from '@testing-library/react-native'
import { Platform } from 'react-native'
import type { Travel } from '@/types/types'
import i18n from '@/i18n/instance'
import QuickFacts from '@/components/travel/QuickFacts'
import { getTravelQuickFactCategories } from '@/components/travel/travelQuickFactCategories'

jest.mock('react-native', () => {
  const RN = jest.requireActual('react-native')
  return {
    ...RN,
    Platform: { OS: 'web', select: (obj: any) => obj.web || obj.default },
    useWindowDimensions: () => ({ width: 1024, height: 768 }),
  }
})

let mockDictionarySettled = true
jest.mock('@/components/travel/hooks/usePointListCategoryDictionaryModel', () => ({
  usePointListCategoryDictionaryModel: () => ({ categoryIdToName: new Map([['33', 'Pałac']]), initialDictionarySettled: mockDictionarySettled }),
}))

const baseTravel: any = {
  id: 1,
  monthName: 'Март',
  year: '2024',
  number_days: 5,
  countryName: 'Польша',
  travelAddress: [],
}

const originalPlatform = Platform.OS

beforeEach(() => {
  mockDictionarySettled = true
  Object.defineProperty(Platform, 'OS', { configurable: true, value: 'web' })
})
afterEach(() => {
  Object.defineProperty(Platform, 'OS', { configurable: true, value: originalPlatform })
})

describe('QuickFacts', () => {
  it('releases the hero only after the actual dictionary commit', async () => {
    mockDictionarySettled = false
    const ready = jest.fn()
    const props = { travel: baseTravel, onCategoryPress: jest.fn(), filterCategoriesById: true, onInitialDictionaryReady: ready }
    const view = await render(<QuickFacts {...props} />)
    expect(ready).not.toHaveBeenCalled()
    mockDictionarySettled = true
    const nextProps = { ...props, travel: { ...baseTravel } }
    await view.rerender(<QuickFacts {...nextProps} />)
    expect(ready).toHaveBeenCalledTimes(1)
    // Ordinary renders and unchanged dictionaries do not restart the callback.
    await view.rerender(<QuickFacts {...nextProps} />)
    expect(ready).toHaveBeenCalledTimes(1)
  })

  it('fails open after a bounded wait following mount and cancels timeout on unmount', async () => {
    jest.useFakeTimers()
    mockDictionarySettled = false
    const ready = jest.fn()
    const props = { travel: baseTravel, onCategoryPress: jest.fn(), filterCategoriesById: true, onInitialDictionaryReady: ready }
    try {
      const view = await render(<QuickFacts {...props} />)
      await act(async () => { jest.advanceTimersByTime(999) })
      expect(ready).not.toHaveBeenCalled()
      await act(async () => { jest.advanceTimersByTime(1) })
      expect(ready).toHaveBeenCalledTimes(1)
      await view.unmount()
      const cancelled = jest.fn()
      const second = await render(<QuickFacts {...props} onInitialDictionaryReady={cancelled} />)
      await second.unmount()
      await act(async () => { jest.advanceTimersByTime(1000) })
      expect(cancelled).not.toHaveBeenCalled()
    } finally { jest.useRealTimers() }
  })

  it('shows both badges even when there are no other facts', async () => {
    const { getByLabelText } = await render(<QuickFacts travel={{ companions: [9, 3] } as Travel} />)
    expect(getByLabelText('С собакой')).toBeTruthy()
    expect(getByLabelText('С ребёнком')).toBeTruthy()
  })

  it('shows the exact trip date instead of the month (#5308)', async () => {
    const view = await render(<QuickFacts travel={{ ...baseTravel, trip_date: '2026-03-14' }} />)
    expect(view.getByText('14 марта 2026 г.')).toBeTruthy()
    expect(view.queryByText('Март 2024')).toBeNull()
  })

  it('shows localized reference facts after an English UI switch', async () => {
    const view = await render(<QuickFacts travel={{ ...baseTravel, countryCode: 'pl' }} />)
    expect(view.getByText('Март 2024')).toBeTruthy()
    try {
      await act(async () => { await i18n.changeLanguage('en') })
      expect(view.getByText('March 2024')).toBeTruthy()
      expect(view.getByText('Poland')).toBeTruthy()
    } finally {
      await act(async () => { await i18n.changeLanguage('ru') })
    }
  })

  it('uses the joined point category ID independently of the dictionary language', async () => {
    const travel = {
      ...baseTravel,
      travelAddress: [
        { id: 8, name: 'Point', categoryName: 'Дворец' },
        { id: 9, name: 'Old point', categoryName: 'Старая категория' },
      ],
      coordsMeTravel: [
        { id: 99, lat: 53.1, lng: 27.1, categories: [99] },
        { id: 8, lat: 53.2, lng: 27.2, categories: [33] },
      ],
    }

    expect(getTravelQuickFactCategories(travel, new Map([['33', 'Pałac']]))).toEqual([
      { id: '33', label: 'Pałac' },
      { label: 'Старая категория' },
    ])
    expect(getTravelQuickFactCategories(travel, new Map())).toEqual([
      { id: '33', label: 'Дворец' },
      { label: 'Старая категория' },
    ])

    const select = jest.fn()
    const view = await render(<QuickFacts travel={travel} onCategoryPress={select} filterCategoriesById />)
    expect(view.getByRole('button', { name: 'Категория: Pałac' })).toHaveStyle({ minWidth: 44, minHeight: 44 })
    await fireEvent.press(view.getByText('Pałac'))
    expect(select).toHaveBeenCalledWith('33')
    await fireEvent.press(view.getByText('Старая категория'))
    expect(select).toHaveBeenCalledTimes(1)
  })

  it('only links named categories to proven IDs when a legacy name contains commas', () => {
    const travel = {
      ...baseTravel,
      travelAddress: [
        { id: 8, categoryName: 'Усадьба, парк, Усадьба' },
        { id: 9, categoryName: 'Дом, музей' },
      ],
      coordsMeTravel: [
        { id: 8, categories: [33, 84] },
        { id: 9, categories: [90] },
      ],
    }

    expect(getTravelQuickFactCategories(travel, new Map([['33', 'Dwór, park']]))).toEqual([
      { id: '33', label: 'Dwór, park' },
      { label: 'Усадьба, парк, Усадьба' },
      { id: '90', label: 'Дом, музей' },
    ])
    expect(getTravelQuickFactCategories(travel, new Map([
      ['33', 'Dwór, park'],
      ['84', 'Dwór'],
      ['90', 'Dom, muzeum'],
    ]))).toEqual([
      { id: '33', label: 'Dwór, park' },
      { id: '84', label: 'Dwór' },
      { id: '90', label: 'Dom, muzeum' },
    ])
  })

  it('returns null when there is no data to show', async () => {
    const { queryByLabelText } = await render(<QuickFacts travel={{} as any} />)
    expect(queryByLabelText('Ключевая информация о путешествии')).toBeNull()
  })

  it('does not log RN Web Unexpected text node error', async () => {
    const spy = jest.spyOn(console, 'error').mockImplementation(() => {})

    await render(<QuickFacts travel={baseTravel} />)

    const calls = spy.mock.calls.map((args) => String(args[0] ?? ''))
    const hasUnexpectedTextNode = calls.some((msg) => msg.includes('Unexpected text node'))

    spy.mockRestore()
    expect(hasUnexpectedTextNode).toBe(false)
  })

  it('renders basic facts (date, days, country)', async () => {
    const { getByText, getByLabelText } = await render(<QuickFacts travel={baseTravel} />)

    // контейнер
    expect(getByLabelText('Ключевая информация о путешествии')).toBeTruthy()

    // дата
    expect(getByText('Март 2024')).toBeTruthy()
    // длительность
    expect(getByText('5 дней')).toBeTruthy()
    // страна
    expect(getByText('Польша')).toBeTruthy()
  })

  it('agrees the day noun with the number by the language rule (#2238)', async () => {
    for (const [days, text] of [[1, '1 день'], [2, '2 дня'], [21, '21 день'], [22, '22 дня'], [11, '11 дней']] as const) {
      const { getByText, unmount } = await render(<QuickFacts travel={{ ...baseTravel, number_days: days } as any} />)
      expect(getByText(text)).toBeTruthy()
      await unmount()
    }
  })

  it('normalizes categoryName from string and object and splits by comma', async () => {
    const travelWithCategories: any = {
      ...baseTravel,
      travelAddress: [
        { categoryName: 'Город, История' },
        { categoryName: { id: 1, name: 'Природа, Море' } },
      ],
    }

    const onCategoryPress = jest.fn()
    const { getByText } = await render(
      <QuickFacts travel={travelWithCategories} onCategoryPress={onCategoryPress} />,
    )

    // Теги категорий должны быть развёрнуты и уникальны
    const city = getByText('Город')
    const history = getByText('История')
    const nature = getByText('Природа')
    const sea = getByText('Море')

    expect(city).toBeTruthy()
    expect(history).toBeTruthy()
    expect(nature).toBeTruthy()
    expect(sea).toBeTruthy()

    // Проверяем, что onCategoryPress вызывается по нажатию
    await fireEvent.press(city)
    expect(onCategoryPress).toHaveBeenCalledWith('Город')
  })

  // Метка «Категории» и чипы — один переносимый поток: у них общий родитель,
  // а не отдельная колонка чипов справа от метки.
  it('keeps the categories label and chips in one wrapping flow', async () => {
    const travelWithCategories: any = {
      ...baseTravel,
      travelAddress: [{ categoryName: 'Музей, Статуя' }],
    }
    const { getByText } = await render(<QuickFacts travel={travelWithCategories} />)

    const labelRow = getByText('Категории').parent
    const museumChip = getByText('Музей').parent
    const flow = labelRow?.parent
    expect(flow).toBeTruthy()
    expect(museumChip?.parent).toBe(flow)
    expect(getByText('Статуя').parent?.parent).toBe(flow)
  })

  it('does not treat categories as buttons when onCategoryPress is not provided', async () => {
    const travelWithCategories: any = {
      ...baseTravel,
      travelAddress: [{ categoryName: 'Город' }],
    }

    const { getByText } = await render(<QuickFacts travel={travelWithCategories} />)

    const city = getByText('Город')
    // Нажатие не должно падать и не должно быть обработчика
    await fireEvent.press(city)
    expect(city).toBeTruthy()
  })
})
