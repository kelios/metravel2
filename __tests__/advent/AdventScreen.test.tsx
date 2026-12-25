import { Platform } from 'react-native'
import { act, fireEvent, render, waitFor } from '@testing-library/react-native'
import { QueryClientProvider } from '@tanstack/react-query'

import AdventScreen from '@/components/advent/AdventScreen'
import { ADVENT_UNWRAP_MS } from '@/components/advent/AdventWindowUnwrap'
import { ApiError } from '@/api/clientErrors'
import { useAdventProgressStore } from '@/stores/adventProgressStore'
import { useAuthStore } from '@/stores/authStore'
import { i18n } from '@/i18n'
import { getAdventCampaign } from '@/services/advent/loadCampaign'
import { createTestQueryClient } from '../helpers/testQueryClient'
import { fakeToday } from './fakeToday'

// Сервер адвента (#2864/#2865): по умолчанию «не выкачен» (404), как на проде сейчас.
const mockFetchAdventCampaign = jest.fn()
const mockFetchAdventProgress = jest.fn()
const mockSyncAdventProgress = jest.fn()
const mockFetchYearInReview = jest.fn()
jest.mock('@/api/advent', () => ({
  ...jest.requireActual('@/api/advent'),
  fetchAdventCampaign: (...args: unknown[]) => mockFetchAdventCampaign(...args),
  fetchAdventProgress: (...args: unknown[]) => mockFetchAdventProgress(...args),
  syncAdventProgress: (...args: unknown[]) => mockSyncAdventProgress(...args),
  fetchYearInReview: (...args: unknown[]) => mockFetchYearInReview(...args),
}))
jest.mock('@/hooks/useAchievementsApi', () => ({ useMyAchievements: () => ({ data: undefined }) }))

let mockAuth = { isAuthenticated: true, userId: '7', authReady: true }
jest.mock('@/context/AuthContext', () => ({ useAuth: () => mockAuth }))
jest.mock('@/utils/analytics', () => ({ sendAnalyticsEvent: jest.fn(), queueAnalyticsEvent: jest.fn() }))
// Лист дверцы живёт в Modal — в jest его тело рисуем напрямую (как в badgeDetail.localeSelection).
jest.mock('@/components/ui/BottomSheet', () => {
  const React = require('react')
  const { Pressable, View } = require('react-native')
  return ({ visible, children, onClose }: { visible: boolean; children: React.ReactNode; onClose: () => void }) =>
    visible ? React.createElement(View, { testID: 'advent-sheet-mock' },
      React.createElement(Pressable, { testID: 'advent-sheet-close', onPress: onClose }), children) : null
})
// Сценарии потока проверяют лист сразу; распаковку окна (#3482) — отдельные тесты с движением.
let mockReduceMotion = true
jest.mock('@/hooks/useReduceMotion', () => ({
  ...jest.requireActual('@/hooks/useReduceMotion'),
  useReduceMotion: () => mockReduceMotion,
}))
// #4397: экран сообщает высоту полосы «Подробнее», и плашки встают над ней.
const mockScreenBarPublisher = jest.fn()
jest.mock('@/components/layout/bottomChromeInset', () => ({
  ...jest.requireActual('@/components/layout/bottomChromeInset'),
  useWebScreenBottomBarPublisher: (...args: unknown[]) => mockScreenBarPublisher(...args),
}))
let mockWidth = 1280
jest.mock('@/hooks/useResponsive', () => ({
  useResponsive: () => ({ isPhone: false, isLargePhone: false, width: 1280, height: 800 }),
  useBreakpoints: () => ({ width: mockWidth }),
}))

const renderAt = async (date: Date, client = createTestQueryClient()) => {
  fakeToday(date)
  return await render(
    <QueryClientProvider client={client}>
      <AdventScreen />
    </QueryClientProvider>,
  )
}

const missing = () => Promise.reject(new ApiError(404, 'Not found'))

describe('AdventScreen (#2861)', () => {
  beforeEach(async () => {
    useAdventProgressStore.setState({ byOwner: {} })
    mockAuth = { isAuthenticated: true, userId: '7', authReady: true }
    useAuthStore.setState({ isAuthenticated: false, userId: null })
    mockFetchAdventCampaign.mockImplementation(missing)
    mockFetchAdventProgress.mockImplementation(missing)
    mockSyncAdventProgress.mockImplementation(missing)
    mockFetchYearInReview.mockImplementation(missing)
    mockWidth = 1280
    mockReduceMotion = true
    await i18n.changeLanguage('ru')
  })
  afterEach(() => jest.useRealTimers())

  it.each([false, true])('hides the day-three spoiler until guest local completion (%s) (#4109)', async solved => {
    mockAuth = { isAuthenticated: false, userId: '7', authReady: true };
    useAdventProgressStore.setState({
      byOwner: { guest: { opened: { '3': '2026-12-03' }, tasksDone: solved ? { '3': '2026-12-03' } : {} } },
    });
    const screen = await renderAt(new Date(2026, 11, 5, 12));
    await fireEvent.press(screen.getByTestId('advent-door-3'));
    expect(screen.getByTestId('advent-door-sheet-3')).toBeTruthy();
    expect(screen.queryByTestId('advent-task-auth-required')).toBeNull();
    expect(Boolean(screen.queryByTestId('advent-gift-link'))).toBe(solved);
  })

  it('keeps the dock as a single column on wide screens', async () => {
    const wide = await renderAt(new Date(2026, 11, 3, 12))
    expect(wide.getByTestId('advent-dock')).toBeTruthy()
    expect(wide.queryByTestId('advent-dock-bar')).toBeNull()
  })

  it('lists only opened unfinished tasks, never a completed, future or unopened door, and opens the selected day', async () => {
    mockAuth = { isAuthenticated: false, userId: '7', authReady: true }
    useAdventProgressStore.setState({ byOwner: { guest: {
      opened: { '2': '2026-12-02', '3': '2026-12-03', '4': '2026-12-04' },
      tasksDone: { '3': '2026-12-03' },
    } } })
    const view = await renderAt(new Date(2026, 11, 5, 12))
    expect(view.getByTestId('advent-unfinished-2')).toBeTruthy()
    expect(view.getByTestId('advent-unfinished-4')).toBeTruthy()
    for (const day of [3, 5, 6, 24]) expect(view.queryByTestId(`advent-unfinished-${day}`)).toBeNull()
    await fireEvent.press(view.getByTestId('advent-unfinished-4'))
    expect(await view.findByTestId('advent-door-sheet-4')).toBeTruthy()
  })

  it('collapses the dock into a bar with a sheet on phones', async () => {
    mockWidth = 390
    const phone = await renderAt(new Date(2026, 11, 3, 12))
    // Содержимое панели живёт в одном месте: в скрытой колонке его нет, только в листе.
    expect(phone.queryByTestId('advent-dock', { includeHiddenElements: true })).toBeNull()
    expect(phone.getByTestId('advent-dock-bar')).toBeTruthy()
    expect(phone.queryByTestId('advent-today-action', { includeHiddenElements: true })).toBeNull()
    await fireEvent.press(phone.getByTestId('advent-dock-open'))
    expect(phone.getAllByTestId('advent-today-action', { includeHiddenElements: true })).toHaveLength(1)
    expect(phone.getAllByTestId('advent-bonus-doors', { includeHiddenElements: true })).toHaveLength(1)
  })

  it.each([[390, true], [1280, false]] as const)('lifts floating notices above the phone dock bar at %ipx: %s (#4397)', async (width, enabled) => {
    mockWidth = width
    mockScreenBarPublisher.mockClear()
    const screen = await renderAt(new Date(2026, 11, 3, 12))
    const [ref, lastEnabled] = mockScreenBarPublisher.mock.calls.at(-1) as [{ current: unknown }, boolean]
    expect(lastEnabled).toBe(enabled)
    // Ref — хост-узел обёртки полосы: на web его высоту меряет ResizeObserver.
    expect(Boolean(ref.current)).toBe(enabled)
    expect(Boolean(screen.queryByTestId('advent-dock-bar'))).toBe(enabled)
  })

  it('closes the phone dock sheet before opening the door sheet (no stacked Modals on iOS)', async () => {
    mockWidth = 390
    const phone = await renderAt(new Date(2026, 11, 3, 12))
    await fireEvent.press(phone.getByTestId('advent-dock-open'))
    await fireEvent.press(phone.getByTestId('advent-today-open'))
    expect(phone.queryByTestId('advent-dock-sheet')).toBeNull()
    expect(await phone.findByTestId('advent-door-sheet-3', {}, { timeout: 2000 })).toBeTruthy()
  })

  it('renders both dock variants before the width is known, for the static first frame', async () => {
    mockWidth = 0
    const screen = await renderAt(new Date(2026, 11, 3, 12))
    // Узкая сторона реестра прячет колонку (display:none), широкую на web включает critical CSS.
    expect(screen.getByTestId('advent-dock', { includeHiddenElements: true })).toBeTruthy()
    expect(screen.getByTestId('advent-dock-bar')).toBeTruthy()
  })

  it('shows only the countdown in the phone bar before launch', async () => {
    mockWidth = 390
    const screen = await renderAt(new Date(2026, 10, 2, 12))
    expect(screen.getByTestId('advent-countdown').props.children).toMatch(/Дверца 1 откроется/)
    expect(screen.queryByText('Открыто 0 из 24')).toBeNull()
  })

  // #3508: бонусы называются датой, «все открыты» — только когда открыты все.
  it('names the next bonus door by its date in the countdown', async () => {
    const screen = await renderAt(new Date(2026, 11, 27, 12))
    expect(screen.getByTestId('advent-countdown').props.children).toMatch(/^Бонусная дверца 31 декабря откроется/)
  })

  it('after the last door says every door is available while some stay unopened', async () => {
    useAdventProgressStore.setState({ byOwner: { u7: { opened: { '1': '2026-12-01', '2': '2026-12-02' }, tasksDone: {} } } })
    const screen = await renderAt(new Date(2027, 0, 8, 12))
    expect(screen.getByTestId('advent-countdown').props.children).toBe('Все дверцы уже доступны — пропущенные можно открыть в любой момент')
  })

  it('on a phone puts today’s door before the house and opens it from there', async () => {
    mockWidth = 390
    const screen = await renderAt(new Date(2026, 11, 5, 12))
    expect(screen.getByTestId('advent-today-bar')).toBeTruthy()
    expect(screen.getByText(/^Дверца 5: /)).toBeTruthy()
    await fireEvent.press(screen.getByTestId('advent-today-bar-open'))
    expect(screen.getByTestId('advent-door-sheet-5')).toBeTruthy()
  })

  it('has no today bar on a phone before launch and none on a wide screen', async () => {
    mockWidth = 390
    expect((await renderAt(new Date(2026, 10, 28, 12))).queryByTestId('advent-today-bar')).toBeNull()
    mockWidth = 1280
    expect((await renderAt(new Date(2026, 11, 5, 12))).queryByTestId('advent-today-bar')).toBeNull()
  })

  // #3516: легенда объясняет значки окон, вехи дают промежуточные цели.
  it('shows the window legend and progress milestones while the campaign runs', async () => {
    const opened = Object.fromEntries(Array.from({ length: 7 }, (_, i) => [String(i + 1), `2026-12-0${i + 1}`]))
    useAdventProgressStore.setState({ byOwner: { u7: { opened, tasksDone: {} } } })
    const screen = await renderAt(new Date(2026, 11, 8, 12))
    expect(screen.getByTestId('advent-window-legend')).toBeTruthy()
    expect(screen.getByText('Пропущена — можно открыть')).toBeTruthy()
    expect(screen.getByTestId('advent-milestone-7-reached')).toBeTruthy()
    expect(screen.getByTestId('advent-milestone-14')).toBeTruthy()
    expect(screen.getByTestId('advent-milestone-24')).toBeTruthy()
    const milestones = screen.getByTestId('advent-milestones')
    expect(milestones.props.accessibilityLabel).toBe('Вехи 7, 14 и 24 дверцы: пройдено 1 из 3')
    expect(milestones.props.accessibilityRole).toBe('image')
  })

  // #3517: в листе дверцы дня — что ждёт дальше, без подарка.
  it('teases the next door in today’s sheet only', async () => {
    const screen = await renderAt(new Date(2026, 11, 5, 12))
    await fireEvent.press(screen.getByTestId('advent-door-5'))
    expect(screen.getByTestId('advent-next-door')).toBeTruthy()
    expect(screen.getByText('Завтра')).toBeTruthy()
    expect(screen.getByTestId('advent-next-door-line').props.children).toBe('Дверца 6: загадка')
  })

  it('names a later bonus door with its date instead of “tomorrow” and has no teaser on a past door', async () => {
    const bonus = await renderAt(new Date(2026, 11, 25, 12))
    await fireEvent.press(bonus.getByTestId('advent-door-25'))
    expect(bonus.getByText('Следующая дверца')).toBeTruthy()
    expect(bonus.getByTestId('advent-next-door-line').props.children).toBe('Бонусная дверца 31 декабря: план поездки')
    expect(bonus.queryByText('Откроется 31 декабря')).toBeNull()

    const past = await renderAt(new Date(2026, 11, 5, 12))
    await fireEvent.press(past.getByTestId('advent-door-3'))
    expect(past.queryByTestId('advent-next-door')).toBeNull()
  })

  it('has neither legend nor milestones before launch', async () => {
    const screen = await renderAt(new Date(2026, 10, 28, 12))
    expect(screen.queryByTestId('advent-window-legend')).toBeNull()
    expect(screen.queryByTestId('advent-milestones')).toBeNull()
  })

  it('renders 27 doors with 1–3 available on 03.12 and the rest locked', async () => {
    const screen = await renderAt(new Date(2026, 11, 3, 12))
    for (let day = 1; day <= 27; day += 1) expect(screen.getByTestId(`advent-door-${day}`)).toBeTruthy()
    expect(screen.getByTestId('advent-door-3').props.accessibilityState.disabled).toBe(false)
    expect(screen.getByTestId('advent-door-4').props.accessibilityState.disabled).toBe(true)
    expect(screen.getByText('Открыто 0 из 24 дверец')).toBeTruthy()
    expect(screen.getByTestId('advent-house-facade')).toBeTruthy()
    expect(screen.getByTestId('advent-bonus-doors')).toBeTruthy()
    expect(screen.getByText('25 декабря')).toBeTruthy()
    expect(screen.getByText('31 декабря')).toBeTruthy()
    expect(screen.getByText('7 января')).toBeTruthy()
    // Дата бонуса — заголовок плитки; подпись закрытого бонуса её не повторяет.
    expect(screen.queryByText('Откроется 25 декабря')).toBeNull()
    expect(screen.getAllByText('Откроется')).toHaveLength(3)
    expect(screen.queryByText('26')).toBeNull()
    expect(screen.queryByText('27')).toBeNull()
    expect(screen.getByTestId('advent-countdown').props.children).toMatch(/Дверца 4 откроется/)
  })

  it('uses the existing open flow for today’s primary action and keeps prelaunch doors locked', async () => {
    const screen = await renderAt(new Date(2026, 11, 1, 12))
    expect(screen.getByTestId('advent-today-action')).toBeTruthy()
    await fireEvent.press(screen.getByTestId('advent-today-open'))
    expect(screen.getByTestId('advent-door-sheet-1')).toBeTruthy()
    // Дверца 1 с v3 — квест и вопрос: открытие пишет дверцу, задание ждёт ответа (#3487).
    expect(useAdventProgressStore.getState().byOwner.u7.opened['1']).toBe('2026-12-01')
    expect(useAdventProgressStore.getState().byOwner.u7.tasksDone['1']).toBeUndefined()
  })

  it('shows an honest countdown before launch, without a current-day action or fake progress', async () => {
    const screen = await renderAt(new Date(2026, 10, 2, 12))
    expect(screen.queryByTestId('advent-today-action')).toBeNull()
    expect(screen.getByTestId('advent-countdown').props.children).toMatch(/Дверца 1 откроется/)
    await fireEvent.press(screen.getByTestId('advent-door-1'))
    expect(screen.queryByTestId('advent-door-sheet-1')).toBeNull()
    // До старта — только отсчёт, без нулевых счётчиков прогресса и серии.
    expect(screen.queryByText('Открыто 0 из 24 дверец')).toBeNull()
    expect(screen.queryByText('Серия день в день: 0')).toBeNull()
    expect(useAdventProgressStore.getState().byOwner.u7).toBeUndefined()
  })

  it.each([true, false])('keeps the secret bonus title hidden until opened (authenticated=%s)', async (isAuthenticated) => {
    mockAuth = { isAuthenticated, userId: isAuthenticated ? '7' : null as unknown as string, authReady: true }
    const secret = getAdventCampaign().doors.find((door) => door.secret)!
    const screen = await renderAt(new Date(2027, 0, 7, 12))
    // #3508: бонус называется датой, а не внутренним номером.
    expect(screen.getByText('Бонусная дверца 7 января: Секрет')).toBeTruthy()
    expect(screen.queryByText(secret.gift.title, { exact: false })).toBeNull()

    await fireEvent.press(screen.getByTestId('advent-today-open'))
    expect(screen.getByTestId(`advent-door-sheet-${secret.day}`)).toBeTruthy()
    expect(screen.getByText(secret.gift.title)).toBeTruthy()
    expect(screen.getByText(`Бонусная дверца 7 января: ${secret.gift.title}`)).toBeTruthy()
  })

  it('opens a door into the sheet, marks the task done and updates progress', async () => {
    // Дверца 17 — переход с ручной отметкой «Сделано» (книга в подарок).
    const screen = await renderAt(new Date(2026, 11, 17, 12))
    await fireEvent.press(screen.getByTestId('advent-door-17'))
    expect(screen.getByTestId('advent-door-sheet-17')).toBeTruthy()
    expect(screen.getByText('Открыто 1 из 24 дверец')).toBeTruthy()
    expect(screen.queryByTestId('advent-task-server-credit-hint')).toBeNull()
    await fireEvent.press(screen.getByTestId('advent-task-done-button'))
    expect(screen.getByTestId('advent-task-done')).toBeTruthy()
    const progress = useAdventProgressStore.getState().byOwner.u7
    expect(progress.opened['17']).toBe('2026-12-17')
    expect(progress.tasksDone['17']).toBe('2026-12-17')
    expect(screen.getByText('Заданий выполнено: 1')).toBeTruthy()
  })

  // #2940: статусы «Хочу/Планирую/Был», подписку, оценку, peer-значок и шаг
  // квеста засчитывает сервер — ручной отметки нет, вместо неё подсказка.
  it('shows the action link and a server-credit hint instead of the manual "done" button', async () => {
    const screen = await renderAt(new Date(2026, 11, 14, 12))
    await fireEvent.press(screen.getByTestId('advent-door-14'))
    expect(screen.getByText('Спасибо автору')).toBeTruthy()
    expect(screen.getByTestId('advent-task-cta')).toBeTruthy()
    expect(screen.getByText('Засчитаем, когда вы это сделаете')).toBeTruthy()
    expect(screen.queryByTestId('advent-task-done-button')).toBeNull()
    expect(useAdventProgressStore.getState().byOwner.u7.tasksDone['14']).toBeUndefined()
  })

  it('opens the new story editor from door 4 and waits for server credit', async () => {
    const screen = await renderAt(new Date(2026, 11, 4, 12))
    await fireEvent.press(screen.getByTestId('advent-door-4'))
    expect(screen.getByText('Первая страница вашей книги путешествий')).toBeTruthy()
    expect(screen.queryByTestId('advent-region-switch')).toBeNull()
    expect(screen.queryByTestId('advent-gift-media')).toBeNull()
    expect(screen.queryByTestId('advent-gift-link')).toBeNull()
    expect(screen.queryByTestId('advent-task-done-button')).toBeNull()
    await fireEvent.press(screen.getByText('Начать свою историю'))
    const { router } = jest.requireMock('expo-router') as { router: { push: jest.Mock } }
    expect(router.push).toHaveBeenCalledWith('/travel/new?from=advent&day=4')
    expect(useAdventProgressStore.getState().byOwner.u7.tasksDone['4']).toBeUndefined()
  })

  // #3487: игра с запасным `type: open` засчитывается итогом игры, а не открытием.
  it('credits the quiz at submission and shows the same title and selections after closing the door', async () => {
    const screen = await renderAt(new Date(2026, 11, 5, 12))
    await fireEvent.press(screen.getByTestId('advent-door-5'))
    expect(screen.getByTestId('advent-selfcheck')).toBeTruthy()
    expect(useAdventProgressStore.getState().byOwner.u7.tasksDone['5']).toBeUndefined()
    for (const index of [0, 3, 5]) await fireEvent.press(screen.getByTestId(`advent-selfcheck-item-${index}`))
    await fireEvent.press(screen.getByTestId('advent-selfcheck-submit'))
    expect(useAdventProgressStore.getState().byOwner.u7.tasksDone['5']).toBe('2026-12-05')
    expect(screen.getByText('Любопытный странник')).toBeTruthy()
    expect(screen.getByText('Ваши ответы')).toBeTruthy()
    await fireEvent.press(screen.getByTestId('advent-sheet-close'))
    expect(screen.queryByTestId('advent-selfcheck-result')).toBeNull()
    await fireEvent.press(screen.getByTestId('advent-door-5'))
    expect(screen.getByText('Любопытный странник')).toBeTruthy()
    expect(screen.getByText('Задание выполнено 5 декабря — подарок ваш')).toBeTruthy()
    expect(screen.getByTestId('advent-selfcheck-item-3').props.accessibilityState).toEqual({ checked: true, disabled: true })
    expect(screen.getByTestId('advent-selfcheck-item-1').props.accessibilityState).toEqual({ checked: false, disabled: true })
    expect(screen.queryByTestId('advent-selfcheck-celebration')).toBeNull()
  })

  it('lets an already credited door save missing answers without a new reward', async () => {
    useAdventProgressStore.getState().completeTask('u7', 5, '2026-12-05')
    const screen = await renderAt(new Date(2026, 11, 6, 12))
    await fireEvent.press(screen.getByTestId('advent-door-5'))
    expect(screen.getByTestId('advent-selfcheck-missing-result')).toBeTruthy()
    expect(screen.queryByTestId('advent-selfcheck-submit')).toBeNull()
    await fireEvent.press(screen.getByTestId('advent-selfcheck-replay'))
    expect(screen.getByText('Задание выполнено 5 декабря — подарок ваш')).toBeTruthy()
    await fireEvent.press(screen.getByTestId('advent-selfcheck-submit'))
    expect(screen.getByText('Путешественник в начале пути')).toBeTruthy()
    expect(screen.queryByTestId('advent-selfcheck-celebration')).toBeNull()
    expect(useAdventProgressStore.getState().byOwner.u7.tasksDone['5']).toBe('2026-12-05')
    await fireEvent.press(screen.getByTestId('advent-sheet-close'))
    await fireEvent.press(screen.getByTestId('advent-door-5'))
    expect(screen.getByText('Путешественник в начале пути')).toBeTruthy()
    expect(screen.queryByTestId('advent-selfcheck-submit')).toBeNull()
  })

  it('checks a riddle answer in place: wrong is soft, right completes the task', async () => {
    const screen = await renderAt(new Date(2026, 11, 1, 12))
    await fireEvent.press(screen.getByTestId('advent-door-1'))
    await fireEvent.press(screen.getByTestId('advent-riddle-option-Колокольчик на палке'))
    expect(screen.getByTestId('advent-riddle-wrong')).toBeTruthy()
    expect(useAdventProgressStore.getState().byOwner.u7.tasksDone['1']).toBeUndefined()
    await fireEvent.press(screen.getByTestId('advent-riddle-option-Бумажный светильник со свечой'))
    expect(useAdventProgressStore.getState().byOwner.u7.tasksDone['1']).toBe('2026-12-01')
  })

  // #3551: дверца 3 — «Фото по кусочкам», дверца 7 — «Битва»; обе засчитываются самой игрой.
  it('solves the photo puzzle of door 3 and the battle of door 7 in place', async () => {
    const screen = await renderAt(new Date(2026, 11, 7, 12))
    await fireEvent.press(screen.getByTestId('advent-door-3'))
    expect(screen.getByTestId('advent-reveal')).toBeTruthy()
    expect(screen.queryByTestId('advent-riddle-input')).toBeNull()
    await fireEvent.press(screen.getByTestId('advent-reveal-option-0'))
    expect(useAdventProgressStore.getState().byOwner.u7.tasksDone['3']).toBeUndefined()
    await fireEvent.press(screen.getByTestId('advent-reveal-option-1'))
    expect(useAdventProgressStore.getState().byOwner.u7.tasksDone['3']).toBe('2026-12-07')
    await fireEvent(screen.getByTestId('advent-door-sheet-3'), 'touchEnd')
    await fireEvent.press(screen.getByTestId('advent-door-7'))
    expect(screen.queryByTestId('advent-task-cta')).toBeNull()
    for (const index of [0, 2, 4, 6, 0, 4, 0]) await fireEvent.press(screen.getByTestId(`advent-bracket-entry-${index}`))
    expect(screen.getByTestId('advent-bracket-result')).toBeTruthy()
    expect(useAdventProgressStore.getState().byOwner.u7.tasksDone['7']).toBe('2026-12-07')
  })

  // #3554: дверца 24 — игра «Итоги года»; открытием она больше не засчитывается. Недоступный
  // в тесте агрегат итогов означает «делиться нечем» — дверца засчитывается сразу.
  it('door 24: the year-in-review card is the task — an unavailable year counts the door', async () => {
    // A real terminal server error requires a verified account; a disabled/pending query is not completion.
    useAuthStore.setState({ isAuthenticated: true, userId: '7', authReady: true })
    const screen = await renderAt(new Date(2026, 11, 24, 12))
    await fireEvent.press(screen.getByTestId('advent-door-24'))
    expect(screen.getByTestId('advent-yearshare')).toBeTruthy()
    expect(await screen.findByTestId('advent-yir-unavailable')).toBeTruthy()
    await waitFor(() => expect(useAdventProgressStore.getState().byOwner.u7.tasksDone['24']).toBe('2026-12-24'))
    // Делиться было нечем — без «Итоги отправлены».
    expect(screen.getByTestId('advent-yearshare-celebration')).toBeTruthy()
    expect(screen.queryByText(/Итоги отправлены/)).toBeNull()
  })

  // Засчитанная раньше дверца 24 игру не рисует — карточку итогов держит лист, подарок не пропадает.
  it('door 24 credited earlier still shows the year-in-review card', async () => {
    useAdventProgressStore.setState({ byOwner: { u7: { opened: { '24': '2026-12-24' }, tasksDone: { '24': '2026-12-24' } } } })
    const screen = await renderAt(new Date(2026, 11, 26, 12))
    await fireEvent.press(screen.getByTestId('advent-door-24'))
    expect(screen.queryByTestId('advent-yearshare')).toBeNull()
    expect(screen.getByTestId('advent-task-done')).toBeTruthy()
    expect(await screen.findByTestId('advent-yir-unavailable')).toBeTruthy()
  })

  it('lets a guest open the gift but routes site-action tasks to login with a return path', async () => {
    mockAuth = { isAuthenticated: false, userId: null as unknown as string, authReady: true }
    const screen = await renderAt(new Date(2026, 11, 4, 12))
    await fireEvent.press(screen.getByTestId('advent-door-4'))
    expect(screen.getByTestId('advent-guest-block')).toBeTruthy()
    expect(useAdventProgressStore.getState().byOwner.guest.opened['4']).toBe('2026-12-04')
    expect(useAdventProgressStore.getState().byOwner.guest.tasksDone['4']).toBeUndefined()
    const { router } = jest.requireMock('expo-router') as { router: { push: jest.Mock } }
    await fireEvent.press(screen.getByTestId('advent-guest-login'))
    expect(router.push).toHaveBeenCalledWith(expect.stringMatching(/^\/login\?redirect=%2Fadvent%3Fday%3D4&intent=advent$/))
  })

  // #3519: гость играет до входа; решение ждёт входа на этом устройстве.
  it('lets a guest solve a riddle, keeps it on the device and asks to sign in to count it', async () => {
    mockAuth = { isAuthenticated: false, userId: null as unknown as string, authReady: true }
    const screen = await renderAt(new Date(2026, 11, 1, 12))
    await fireEvent.press(screen.getByTestId('advent-door-1'))
    expect(screen.queryByTestId('advent-guest-block')).toBeNull()
    expect(screen.queryByTestId('advent-guest-solved')).toBeNull()
    await fireEvent.press(screen.getByTestId('advent-riddle-option-Бумажный светильник со свечой'))
    expect(useAdventProgressStore.getState().byOwner.guest.tasksDone['1']).toBe('2026-12-01')
    expect(screen.getByTestId('advent-guest-solved')).toBeTruthy()
    expect(screen.getByText('Дверца 1 ждёт: войдите, чтобы засчитать')).toBeTruthy()
    expect(screen.getByTestId('advent-reward-state').props.children).toBe('Ждёт вас')
    const { router } = jest.requireMock('expo-router') as { router: { push: jest.Mock } }
    await fireEvent.press(screen.getByTestId('advent-guest-login'))
    expect(router.push).toHaveBeenCalledWith(expect.stringMatching(/^\/login\?redirect=%2Fadvent%3Fday%3D1&intent=advent$/))
  })

  // Гостю зачёта нет: ни «+XP», ни «засчитана» — только «ждёт входа» (#3519).
  it('celebrates a guest selfcheck without crediting the door or showing XP', async () => {
    mockAuth = { isAuthenticated: false, userId: null as unknown as string, authReady: true }
    const screen = await renderAt(new Date(2026, 11, 5, 12))
    await fireEvent.press(screen.getByTestId('advent-door-5'))
    await fireEvent.press(screen.getByTestId('advent-selfcheck-submit'))
    expect(screen.getByText('Звание ваше!')).toBeTruthy()
    expect(screen.queryByText(/засчитана/)).toBeNull()
    expect(screen.queryByTestId('advent-selfcheck-celebration-xp')).toBeNull()
    expect(screen.getByText('Дверца 5 ждёт: войдите, чтобы засчитать')).toBeTruthy()
    expect(useAdventProgressStore.getState().byOwner.guest.tasksDone['5']).toBe('2026-12-05')
    await fireEvent.press(screen.getByTestId('advent-sheet-close'))
    await fireEvent.press(screen.getByTestId('advent-door-5'))
    expect(screen.getByTestId('advent-selfcheck-result')).toBeTruthy()
    expect(screen.getByTestId('advent-guest-solved')).toBeTruthy()
    expect(screen.queryByTestId('advent-task-done')).toBeNull()
  })

  it('distinguishes a guest opening from a saved quiz result (#4074)', async () => {
    mockAuth = { isAuthenticated: false, userId: null as unknown as string, authReady: true }
    useAdventProgressStore.setState({
      byOwner: { guest: { opened: { '5': '2026-12-05' }, tasksDone: {} } },
    })
    const screen = await renderAt(new Date(2026, 11, 6, 12))
    await fireEvent.press(screen.getByTestId('advent-door-5'))
    expect(screen.getByTestId('advent-selfcheck-submit')).toBeTruthy()
    expect(screen.queryByTestId('advent-guest-solved')).toBeNull()
    expect(screen.queryByTestId('advent-selfcheck-replay')).toBeNull()
    expect(useAdventProgressStore.getState().byOwner.guest.tasksDone['5']).toBeUndefined()
  })

  it('shows only an optional replay for legacy guest completion without answers (#4074)', async () => {
    mockAuth = { isAuthenticated: false, userId: null as unknown as string, authReady: true }
    useAdventProgressStore.setState({
      byOwner: { guest: { opened: { '5': '2026-12-05' }, tasksDone: { '5': '2026-12-05' } } },
    })
    const screen = await renderAt(new Date(2026, 11, 6, 12))
    await fireEvent.press(screen.getByTestId('advent-door-5'))
    expect(screen.getByTestId('advent-selfcheck-missing-result')).toBeTruthy()
    expect(screen.getByText(/Отметка о прохождении сохранена/)).toBeTruthy()
    expect(screen.queryByText(/Решение сохранено/)).toBeNull()
    expect(screen.queryByTestId('advent-selfcheck-item-0')).toBeNull()
    expect(screen.queryByTestId('advent-selfcheck-submit')).toBeNull()

    await fireEvent.press(screen.getByTestId('advent-selfcheck-replay'))
    expect(screen.getByTestId('advent-selfcheck-item-0')).toBeTruthy()
    await fireEvent.press(screen.getByTestId('advent-selfcheck-item-0'))
    await fireEvent.press(screen.getByTestId('advent-selfcheck-submit'))
    expect(screen.getByTestId('advent-selfcheck-result')).toBeTruthy()
    expect(screen.queryByTestId('advent-selfcheck-celebration')).toBeNull()
    expect(useAdventProgressStore.getState().byOwner.guest.tasksDone['5']).toBe('2026-12-05')
    expect(screen.getByText(/Решение сохранено/)).toBeTruthy()

    await fireEvent.press(screen.getByTestId('advent-sheet-close'))
    await fireEvent.press(screen.getByTestId('advent-door-5'))
    expect(screen.getByTestId('advent-selfcheck-result')).toBeTruthy()
    expect(screen.queryByTestId('advent-selfcheck-replay')).toBeNull()
  })

  // #3520: у прошлой дверцы задание «дверцы», а не «на сегодня»; вишлист — одна инструкция.
  it('names a past door’s task without “today” and keeps today’s wording', async () => {
    const screen = await renderAt(new Date(2026, 11, 8, 12))
    await fireEvent.press(screen.getByTestId('advent-door-3'))
    expect(screen.getByText('Задание дверцы')).toBeTruthy()
    expect(screen.queryByText('Маленькое задание на сегодня')).toBeNull()
    await fireEvent.press(screen.getByTestId('advent-door-8'))
    expect(screen.getByText('Маленькое задание на сегодня')).toBeTruthy()
  })

  it('shows the wishlist instruction once for a signed-in user', async () => {
    const screen = await renderAt(new Date(2026, 11, 2, 12))
    await fireEvent.press(screen.getByTestId('advent-door-2'))
    expect(screen.getByText(/^Отметьте «Был здесь» или «Хочу поехать»/)).toBeTruthy()
    expect(screen.queryByText(/^Отметьте три места/)).toBeNull()
  })

  it('keeps the wishlist game behind sign-in: it writes to account lists', async () => {
    mockAuth = { isAuthenticated: false, userId: null as unknown as string, authReady: true }
    const screen = await renderAt(new Date(2026, 11, 2, 12))
    await fireEvent.press(screen.getByTestId('advent-door-2'))
    expect(screen.getByTestId('advent-guest-block')).toBeTruthy()
  })

  it('does not write progress while auth is not ready', async () => {
    mockAuth = { isAuthenticated: false, userId: null as unknown as string, authReady: false }
    const screen = await renderAt(new Date(2026, 11, 1, 12))
    await fireEvent.press(screen.getByTestId('advent-door-1'))
    expect(useAdventProgressStore.getState().byOwner).toEqual({})
  })

  it('opens the door from the ?day= return path through the same press flow', async () => {
    const expoRouter = jest.requireMock('expo-router') as { useLocalSearchParams: () => Record<string, string> }
    const original = expoRouter.useLocalSearchParams
    expoRouter.useLocalSearchParams = () => ({ day: '1' })
    try {
      const screen = await renderAt(new Date(2026, 11, 1, 12))
      expect(await screen.findByTestId('advent-door-sheet-1')).toBeTruthy()
      expect(useAdventProgressStore.getState().byOwner.u7.opened['1']).toBe('2026-12-01')
    } finally {
      expoRouter.useLocalSearchParams = original
    }
  })

  it.each([23, 24])('future link %i shows the opening date without recording progress, then opens after the date', async day => {
    const platform = Platform.OS, savedUrl = window.location.href, savedState = window.history.state
    ;(Platform as { OS: string }).OS = 'web'
    mockWidth = 390
    mockAuth = { isAuthenticated: false, userId: '7', authReady: true }
    window.history.replaceState({}, '', `/advent?day=${day}`)
    try {
      const first = await renderAt(new Date(2026, 11, 22, 12))
      expect(await first.findByTestId('advent-future-link')).toBeTruthy()
      expect(first.getByText(`Дверца ${day} откроется ${day} декабря.`)).toBeTruthy()
      expect(first.queryByTestId(`advent-door-sheet-${day}`)).toBeNull()
      expect(useAdventProgressStore.getState().byOwner.guest?.opened?.[String(day)]).toBeUndefined()
      expect(first.getByTestId('advent-future-today')).toBeTruthy()
      await first.unmount()
      const later = await renderAt(new Date(2026, 11, day, 12))
      expect(await later.findByTestId(`advent-door-sheet-${day}`)).toBeTruthy()
      expect(later.queryByTestId('advent-future-link')).toBeNull()
      await later.unmount()
    } finally {
      ;(Platform as { OS: string }).OS = platform
      window.history.replaceState(savedState, '', savedUrl)
    }
  })

  it('a restored locked history entry does not open or credit itself at midnight', async () => {
    const platform = Platform.OS, savedUrl = window.location.href, savedState = window.history.state
    ;(Platform as { OS: string }).OS = 'web'
    window.history.replaceState({}, '', '/advent')
    try {
      const view = await renderAt(new Date(2026, 11, 22, 12))
      await act(async () => {
        window.history.replaceState({}, '', '/advent?day=23')
        window.dispatchEvent(new PopStateEvent('popstate'))
      })
      expect(await view.findByTestId('advent-future-link')).toBeTruthy()
      await act(async () => {
        jest.setSystemTime(new Date(2026, 11, 23, 12))
        window.dispatchEvent(new Event('focus'))
      })
      await waitFor(() => expect(view.queryByTestId('advent-future-link')).toBeNull())
      expect(view.queryByTestId('advent-door-sheet-23')).toBeNull()
      expect(useAdventProgressStore.getState().byOwner.u7?.opened?.['23']).toBeUndefined()
      expect(useAdventProgressStore.getState().byOwner.u7?.tasksDone?.['23']).toBeUndefined()
      await view.unmount()
    } finally {
      ;(Platform as { OS: string }).OS = platform
      window.history.replaceState(savedState, '', savedUrl)
    }
  })

  it('web: Close clears only day and the door stays closed after remount (#4076)', async () => {
    const platform = Platform.OS
    const savedUrl = window.location.href
    const savedState = window.history.state
    ;(Platform as { OS: string }).OS = 'web'
    mockWidth = 390
    window.history.replaceState({ id: 'advent-deep-link' }, '', '/advent?day=13&utm_source=qa#dock')
    try {
      const first = await renderAt(new Date(2026, 11, 13, 12))
      expect(await first.findByTestId('advent-door-sheet-13')).toBeTruthy()
      await fireEvent.press(first.getByTestId('advent-sheet-close'))
      expect(window.location.search).toBe('?utm_source=qa')
      expect(window.location.hash).toBe('#dock')
      expect(window.history.state).toEqual({ id: 'advent-deep-link' })
      await first.unmount()
      const refreshed = await renderAt(new Date(2026, 11, 13, 12))
      await waitFor(() => expect(refreshed.getByTestId('advent-door-13')).toBeTruthy())
      expect(refreshed.queryByTestId('advent-door-sheet-13')).toBeNull()
      await refreshed.unmount()
    } finally {
      ;(Platform as { OS: string }).OS = platform
      window.history.replaceState(savedState, '', savedUrl)
    }
  })

  it('web: Back returns to the same entry and restores its opened door, without recording progress again (#4076)', async () => {
    const platform = Platform.OS
    const savedUrl = window.location.href
    const savedState = window.history.state
    ;(Platform as { OS: string }).OS = 'web'
    mockAuth = { isAuthenticated: false, userId: '7', authReady: true }
    useAdventProgressStore.setState({
      byOwner: { guest: { opened: { '3': '2026-12-03' }, tasksDone: { '3': '2026-12-03' } } },
    })
    window.history.replaceState({ id: 'advent-tapped-entry' }, '', '/advent?utm_source=qa')
    try {
      const advent = await renderAt(new Date(2026, 11, 13, 12))
      const length = window.history.length
      await fireEvent.press(advent.getByTestId('advent-door-3'))
      expect(advent.getByTestId('advent-door-sheet-3')).toBeTruthy()
      expect(window.history.length).toBe(length)
      expect(window.location.search).toBe('?utm_source=qa&day=3')
      expect(window.history.state).toMatchObject({ id: 'advent-tapped-entry', metravelAdventDay: '3' })
      // Guest follows a solved door's link. Simulate the real browser route entry
      // and the source screen remount on Back; no live account or API mutations.
      expect(advent.getByTestId('advent-gift-link')).toBeTruthy()
      await advent.unmount()
      window.history.pushState({ id: 'quest-destination' }, '', '/quests/4/fixture')
      await act(async () => {
        await new Promise<void>((resolve) => {
          window.addEventListener('popstate', () => resolve(), { once: true })
          window.history.back()
        })
      })
      expect(window.history.state?.id).toBe('advent-tapped-entry')
      // Expo can restore the source entry with only its id; ownership or
      // storage can change while away. Back must never write new progress.
      window.history.replaceState({ id: 'advent-tapped-entry' }, '')
      useAdventProgressStore.setState({ byOwner: {} })
      const restored = await renderAt(new Date(2026, 11, 13, 12))
      expect(await restored.findByTestId('advent-door-sheet-3')).toBeTruthy()
      expect(useAdventProgressStore.getState().byOwner.guest?.opened['3']).toBeUndefined()
      expect(useAdventProgressStore.getState().byOwner.guest?.tasksDone['3']).toBeUndefined()
      await restored.unmount()
    } finally {
      ;(Platform as { OS: string }).OS = platform
      window.history.replaceState(savedState, '', savedUrl)
    }
  })

  it('keeps progress separate between identities', async () => {
    useAdventProgressStore.setState({ byOwner: { u7: { opened: { '1': '2026-12-01' }, tasksDone: {} } } })
    mockAuth = { isAuthenticated: true, userId: '8', authReady: true }
    const screen = await renderAt(new Date(2026, 11, 2, 12))
    expect(screen.getByText('Открыто 0 из 24 дверец')).toBeTruthy()
    await fireEvent.press(screen.getByTestId('advent-door-1'))
    expect(useAdventProgressStore.getState().byOwner.u8.opened['1']).toBe('2026-12-02')
    expect(useAdventProgressStore.getState().byOwner.u7.tasksDone).toEqual({})
  })

  describe('server progress (#2867)', () => {
    beforeEach(() => {
      useAuthStore.setState({ isAuthenticated: true, userId: '7', authReady: true })
    })

    it('counts a task the guest solved on this device after sign-in (#3519)', async () => {
      useAdventProgressStore.setState({ byOwner: { guest: { opened: { '3': '2026-12-03' }, tasksDone: { '3': '2026-12-03' } } } })
      await renderAt(new Date(2026, 11, 3, 12))
      await waitFor(() => expect(useAdventProgressStore.getState().byOwner.u7?.tasksDone['3']).toBe('2026-12-03'))
      expect(useAdventProgressStore.getState().byOwner.guest).toBeUndefined()
    })

    it('moves guest progress of this device into the account after sign-in', async () => {
      useAdventProgressStore.setState({ byOwner: { guest: { opened: { '1': '2026-12-01' }, tasksDone: {} } } })
      const screen = await renderAt(new Date(2026, 11, 2, 12))
      await waitFor(() => expect(useAdventProgressStore.getState().byOwner.u7?.opened['1']).toBe('2026-12-01'))
      expect(useAdventProgressStore.getState().byOwner.guest).toBeUndefined()
      expect(screen.getByText('Открыто 1 из 24 дверец')).toBeTruthy()
    })

    it('merges server progress, shows the credited mark instead of the button and syncs local extras once', async () => {
      useAdventProgressStore.setState({ byOwner: { u7: { opened: { '1': '2026-12-01' }, tasksDone: {} } } })
      mockFetchAdventProgress.mockResolvedValue({ opened: { '2': '2026-12-02' }, tasksDone: { '2': '2026-12-02' }, streak: 2 })
      mockSyncAdventProgress.mockImplementation(async (maps: { opened: Record<string, string>; tasksDone: Record<string, string> }) => ({
        opened: maps.opened,
        tasksDone: maps.tasksDone,
        streak: 2,
      }))
      const screen = await renderAt(new Date(2026, 11, 2, 12))
      expect(await screen.findByTestId('advent-sync-synced')).toBeTruthy()
      expect(mockSyncAdventProgress).toHaveBeenCalledTimes(1)
      expect(mockSyncAdventProgress.mock.calls[0][0]).toEqual({
        opened: { '1': '2026-12-01', '2': '2026-12-02' },
        tasksDone: { '2': '2026-12-02' },
      })
      // Серия видна в шапке и в шеринг-карточке — обе берут серверное значение.
      expect(screen.getAllByText('Серия день в день: 2')).toHaveLength(2)
      await fireEvent.press(screen.getByTestId('advent-door-2'))
      expect(screen.getByTestId('advent-task-credited')).toBeTruthy()
      expect(screen.queryByTestId('advent-task-done-button')).toBeNull()
    })

    it('after the server credits a site action the status reads "saved to account" (#2940)', async () => {
      useAdventProgressStore.setState({ byOwner: { u7: { opened: { '2': '2026-12-02' }, tasksDone: {} } } })
      mockFetchAdventProgress.mockResolvedValue({ opened: { '2': '2026-12-02' }, tasksDone: { '2': '2026-12-02' }, streak: 1 })
      const screen = await renderAt(new Date(2026, 11, 2, 12))
      expect(await screen.findByTestId('advent-sync-synced')).toBeTruthy()
      expect(screen.getByText('Прогресс сохранён в аккаунте')).toBeTruthy()
      expect(mockSyncAdventProgress).not.toHaveBeenCalled()
      await fireEvent.press(screen.getByTestId('advent-door-2'))
      expect(screen.getByTestId('advent-task-credited')).toBeTruthy()
      expect(screen.queryByTestId('advent-task-server-credit-hint')).toBeNull()
    })

    it('hides the gift over the editor and shows server credit on a quick return to the same tab', async () => {
      const router = jest.requireMock('expo-router')
      const focus = jest.spyOn(router, 'useIsFocused').mockReturnValue(true)
      try {
        const client = createTestQueryClient()
        const opened = { '4': '2026-12-04' }
        mockFetchAdventProgress.mockResolvedValue({ opened, tasksDone: {}, streak: 1 })
        const screen = await renderAt(new Date(2026, 11, 4, 12), client)
        const refresh = () => screen.rerender(<QueryClientProvider client={client}><AdventScreen /></QueryClientProvider>)
        await screen.findByTestId('advent-sync-synced')
        await fireEvent.press(screen.getByTestId('advent-door-4'))
        await fireEvent.press(screen.getByTestId('advent-task-cta'))
        focus.mockReturnValue(false)
        await refresh()
        expect(screen.queryByTestId('advent-door-sheet-4')).toBeNull()
        mockFetchAdventProgress.mockResolvedValue({ opened, tasksDone: opened, streak: 1 })
        focus.mockReturnValue(true)
        await refresh()
        expect(await screen.findByTestId('advent-task-credited')).toBeTruthy()
      } finally {
        focus.mockRestore()
      }
    })

    it('a manual mark on a server-credited door is not pushed and does not stick at "this device only" (#2940)', async () => {
      // Отметка «Сделано» с другого устройства или до флага: сервер её отбрасывает.
      useAdventProgressStore.setState({
        byOwner: { u7: { opened: { '2': '2026-12-02', '3': '2026-12-03' }, tasksDone: { '2': '2026-12-02' } } },
      })
      mockFetchAdventProgress.mockResolvedValue({ opened: { '2': '2026-12-02' }, tasksDone: {}, streak: 1 })
      mockSyncAdventProgress.mockImplementation(async (maps: { opened: Record<string, string>; tasksDone: Record<string, string> }) => ({
        opened: maps.opened,
        tasksDone: {},
        streak: 2,
      }))
      const screen = await renderAt(new Date(2026, 11, 3, 12))
      expect(await screen.findByTestId('advent-sync-synced')).toBeTruthy()
      expect(mockSyncAdventProgress).toHaveBeenCalledTimes(1)
      expect(mockSyncAdventProgress.mock.calls[0][0]).toEqual({
        opened: { '2': '2026-12-02', '3': '2026-12-03' },
        tasksDone: {},
      })
      expect(screen.queryByTestId('advent-sync-local')).toBeNull()
    })

    it('does not claim "saved to account" when the server response drops a local door', async () => {
      useAdventProgressStore.setState({ byOwner: { u7: { opened: { '2': '2026-12-02' }, tasksDone: {} } } })
      mockFetchAdventProgress.mockResolvedValue({ opened: {}, tasksDone: {}, streak: 0 })
      mockSyncAdventProgress.mockResolvedValue({ opened: {}, tasksDone: {}, streak: 0 })
      const screen = await renderAt(new Date(2026, 11, 2, 12))
      await waitFor(() => expect(mockSyncAdventProgress).toHaveBeenCalledTimes(1))
      expect(await screen.findByTestId('advent-sync-local')).toBeTruthy()
      expect(screen.queryByTestId('advent-sync-synced')).toBeNull()
      expect(mockSyncAdventProgress).toHaveBeenCalledTimes(1)
    })

    it('stays on local progress and says so when the advent backend is not deployed', async () => {
      const screen = await renderAt(new Date(2026, 11, 2, 12))
      expect(await screen.findByTestId('advent-sync-local')).toBeTruthy()
      await fireEvent.press(screen.getByTestId('advent-door-2'))
      expect(useAdventProgressStore.getState().byOwner.u7.opened['2']).toBe('2026-12-02')
      expect(mockSyncAdventProgress).not.toHaveBeenCalled()
    })

    it('shows the year-in-review postcard on door 24 when the aggregate is unavailable (#2868)', async () => {
      const screen = await renderAt(new Date(2026, 11, 24, 12))
      await fireEvent.press(screen.getByTestId('advent-door-24'))
      expect(await screen.findByTestId('advent-yir-unavailable')).toBeTruthy()
    })
  })

  it('offers the N/24 share card once a door is opened (#2868)', async () => {
    const screen = await renderAt(new Date(2026, 11, 3, 12))
    expect(screen.queryByTestId('advent-share-card')).toBeNull()
    await fireEvent.press(screen.getByTestId('advent-door-2'))
    expect(screen.getByText('Мой адвент 1/24')).toBeTruthy()
  })

  describe('window unwrap (#3482)', () => {
    it('plays the unwrap on the facade first and opens the sheet only after it', async () => {
      mockReduceMotion = false
      const screen = await renderAt(new Date(2026, 11, 11, 12))
      jest.useFakeTimers({ now: new Date(2026, 11, 11, 12) })
      await fireEvent.press(screen.getByTestId('advent-door-11'))
      // Состояние записано сразу, лист ещё нет — идёт распаковка окна.
      expect(useAdventProgressStore.getState().byOwner.u7.opened['11']).toBe('2026-12-11')
      expect(screen.getByTestId('advent-window-unwrap-11', { includeHiddenElements: true })).toBeTruthy()
      expect(screen.queryByTestId('advent-door-sheet-11')).toBeNull()
      // Тап во время распаковки не открывает второе окно и не пишет его состояние.
      await fireEvent.press(screen.getByTestId('advent-door-10'))
      expect(useAdventProgressStore.getState().byOwner.u7.opened['10']).toBeUndefined()
      await act(async () => {
        jest.advanceTimersByTime(ADVENT_UNWRAP_MS - 100)
      })
      expect(screen.queryByTestId('advent-door-sheet-11')).toBeNull()
      await act(async () => {
        jest.advanceTimersByTime(100)
      })
      expect(screen.getByTestId('advent-door-sheet-11')).toBeTruthy()
      expect(screen.queryByTestId('advent-window-unwrap-11', { includeHiddenElements: true })).toBeNull()
      expect(screen.queryByTestId('advent-door-sheet-10')).toBeNull()
      expect(ADVENT_UNWRAP_MS).toBeGreaterThanOrEqual(800)
    })

    it('reopens an already opened window without the unwrap delay', async () => {
      mockReduceMotion = false
      useAdventProgressStore.setState({ byOwner: { u7: { opened: { '11': '2026-12-11' }, tasksDone: {}, streak: 0 } } } as never)
      const screen = await renderAt(new Date(2026, 11, 11, 12))
      await fireEvent.press(screen.getByTestId('advent-door-11'))
      expect(screen.getByTestId('advent-door-sheet-11')).toBeTruthy()
      expect(screen.queryByTestId('advent-window-unwrap-11', { includeHiddenElements: true })).toBeNull()
    })
  })
})
