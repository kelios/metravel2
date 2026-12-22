/**
 * Размещение сообщения о новом значке (#5270).
 *
 * `overlay` — тост поверх экрана, сам исчезает (профиль, адвент). `inline` —
 * блок в потоке финала квеста: тост поверх закрывал «Квест завершен!» и блок
 * «Первопроходец», то есть результат, ради которого открыт экран.
 */
import { Animated, StyleSheet } from 'react-native'
import { act, fireEvent, render } from '@testing-library/react-native'

import Toast from '@/components/achievements/BadgeUnlockToast'

const mockUseMyAchievements = jest.fn()

jest.mock('@/hooks/useAchievementsApi', () => ({
  useMyAchievements: (...args: unknown[]) => mockUseMyAchievements(...args),
}))

jest.mock('@/components/achievements/BadgeMedal', () => () => null)

// Показанные значки модуль помнит до перезагрузки: у каждого теста свои id.
const badge = (id: number, name: string) => ({ badge: { id, name }, earnedAt: '2026-12-22T09:00:00Z' })

const flat = (node: { props: { style?: unknown } }) => StyleSheet.flatten(node.props.style as never) as Record<string, unknown>

describe('BadgeUnlockToast placement (#5270)', () => {
  beforeEach(() => {
    jest.useFakeTimers()
    mockUseMyAchievements.mockReset()
  })

  afterEach(() => {
    jest.useRealTimers()
  })

  it('overlay: floats above the screen and hides itself', async () => {
    mockUseMyAchievements.mockReturnValue({ data: { recentlyEarned: [badge(1, 'Два региона')] } })
    const view = await render(<Toast />)

    expect(flat(view.getByTestId('badge-unlock-toast')).position).toBe('absolute')
    expect(view.getByText('Два региона')).toBeTruthy()

    await act(async () => { jest.advanceTimersByTime(6000) })
    expect(view.queryByTestId('badge-unlock-toast')).toBeNull()
  })

  it('inline: stays in the parent flow and does not disappear on its own', async () => {
    mockUseMyAchievements.mockReturnValue({ data: { recentlyEarned: [badge(2, 'Два региона')] } })
    const view = await render(<Toast placement="inline" />)

    const wrap = flat(view.getByTestId('badge-unlock-toast'))
    // В потоке: ни абсолютного позиционирования, ни сдвига поверх соседей.
    expect(wrap.position).toBeUndefined()
    expect(wrap.transform).toBeUndefined()

    await act(async () => { jest.advanceTimersByTime(60000) })
    expect(view.getByText('Два региона')).toBeTruthy()
  })

  it('inline: the next badge replaces the current one in place', async () => {
    mockUseMyAchievements.mockReturnValue({
      data: { recentlyEarned: [badge(3, 'Два региона'), badge(4, 'Первый квест')] },
    })
    const view = await render(<Toast placement="inline" />)

    expect(view.getByText('Два региона')).toBeTruthy()
    await act(async () => { jest.advanceTimersByTime(5000) })
    expect(view.getByText('Первый квест')).toBeTruthy()
    expect(view.queryByText('Два региона')).toBeNull()

    await act(async () => { jest.advanceTimersByTime(60000) })
    expect(view.getByText('Первый квест')).toBeTruthy()
  })

  it('overlay: a refetch does not prolong the toast', async () => {
    mockUseMyAchievements.mockReturnValue({ data: { recentlyEarned: [badge(5, 'Два региона')] } })
    const view = await render(<Toast />)

    await act(async () => { jest.advanceTimersByTime(4000) })
    mockUseMyAchievements.mockReturnValue({ data: { recentlyEarned: [badge(5, 'Два региона')] } })
    await view.rerender(<Toast enabled />)
    await act(async () => { jest.advanceTimersByTime(1500) })

    expect(view.queryByTestId('badge-unlock-toast')).toBeNull()
  })

  it('inline: a tap removes the block', async () => {
    mockUseMyAchievements.mockReturnValue({ data: { recentlyEarned: [badge(6, 'Два региона')] } })
    const view = await render(<Toast placement="inline" />)

    await fireEvent.press(view.getByRole('alert'))
    await act(async () => { jest.advanceTimersByTime(1000) })

    expect(view.queryByTestId('badge-unlock-toast')).toBeNull()
  })

  it('inline: a tap right before the rotation does not swallow the next badge', async () => {
    mockUseMyAchievements.mockReturnValue({
      data: { recentlyEarned: [badge(7, 'Два региона'), badge(8, 'Первый квест')] },
    })
    // Мок Animated в jest завершает анимацию сразу. Здесь нужна настоящая
    // последовательность: угасание идёт, таймер меняет значок, и только потом
    // прерванное угасание зовёт свой колбэк.
    const view = await render(<Toast placement="inline" />)
    let endFade: Animated.EndCallback | undefined
    const timing = jest.spyOn(Animated, 'timing').mockImplementation((_value, config) => ({
      start: (callback?: Animated.EndCallback) => { if (config.toValue === 0) endFade = callback },
      stop: () => {},
      reset: () => {},
    }) as Animated.CompositeAnimation)

    await act(async () => { jest.advanceTimersByTime(4400) })
    await fireEvent.press(view.getByRole('alert'))
    await act(async () => { jest.advanceTimersByTime(100) })
    expect(endFade).toBeDefined()
    await act(async () => { endFade?.({ finished: false }) })
    timing.mockRestore()

    expect(view.getByText('Первый квест')).toBeTruthy()
  })

  it('renders nothing without a freshly earned badge', async () => {
    mockUseMyAchievements.mockReturnValue({ data: { recentlyEarned: [] } })
    const view = await render(<Toast placement="inline" />)

    expect(view.queryByTestId('badge-unlock-toast')).toBeNull()
  })
})
