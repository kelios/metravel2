/**
 * Размещение сообщения о новом значке (#5270).
 *
 * `overlay` — тост поверх экрана, сам исчезает (профиль, адвент). `inline` —
 * блок в потоке финала квеста: тост поверх закрывал «Квест завершен!» и блок
 * «Первопроходец», то есть результат, ради которого открыт экран.
 */
import { Animated, StyleSheet } from 'react-native'
import AsyncStorage from '@react-native-async-storage/async-storage'
import { act, fireEvent, render } from '@testing-library/react-native'

import Toast from '@/components/achievements/BadgeUnlockToast'
import { __resetSeenAwardsMemoryForTests } from '@/utils/awardToastSeen'

const mockUseMyAchievements = jest.fn()
const mockOwner = jest.fn<string | null, []>()

jest.mock('@/hooks/useQueryOwner', () => ({
  useQueryOwner: () => mockOwner(),
}))

jest.mock('@/hooks/useAchievementsApi', () => ({
  useMyAchievements: (...args: unknown[]) => ({ scopeId: 'fixture', isCurrentScope: () => true, ...mockUseMyAchievements(...args) }),
}))

jest.mock('@/components/achievements/BadgeMedal', () => () => null)

// Показанные значки помнит хранилище пользователя: у каждого теста свои id.
const badge = (id: number, name: string, earnedAt = '2026-12-22T09:00:00Z') => ({ badge: { id, name }, earnedAt })

const flat = (node: { props: { style?: unknown } }) => StyleSheet.flatten(node.props.style as never) as Record<string, unknown>

describe('BadgeUnlockToast placement (#5270)', () => {
  beforeEach(() => {
    jest.useFakeTimers()
    mockUseMyAchievements.mockReset()
    mockOwner.mockReset()
    mockOwner.mockReturnValue('104')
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

  it('retired inline callback cannot consume an unseen badge before the parent rerenders', async () => {
    let current = true
    const data = { recentlyEarned: [badge(81, 'Old first'), badge(82, 'Unseen next')] }
    mockUseMyAchievements.mockReturnValue({ data, scopeId: 'old', isCurrentScope: () => current })
    const view = await render(<Toast placement="inline" />)
    expect(view.getByText('Old first')).toBeTruthy()
    current = false
    await act(async () => { jest.advanceTimersByTime(4500) })
    expect(view.queryByText('Unseen next')).toBeNull()
    mockUseMyAchievements.mockReturnValue({ data: undefined, scopeId: 'new' })
    await view.rerender(<Toast placement="inline" enabled={false} />)
    expect(view.queryByTestId('badge-unlock-toast')).toBeNull()
    mockUseMyAchievements.mockReturnValue({ data, scopeId: 'new' })
    await view.rerender(<Toast placement="inline" enabled />)
    expect(view.getByText('Unseen next')).toBeTruthy()
  })

  it('announces the server-earned place-discovery aggregate without a fictitious is_fresh flag (#5302)', async () => {
    const earned = {
      ...badge(53, 'Первооткрыватель'),
      id: 5302,
      discovery: [{ place_key: 'coord:50:19', place_name: 'Площадь' }],
    }
    mockUseMyAchievements.mockReturnValue({ data: { recentlyEarned: [earned] } })
    const first = await render(<Toast />)
    expect(first.getByText('Первооткрыватель')).toBeTruthy()
    await first.unmount()
    __resetSeenAwardsMemoryForTests()
    const reopened = await render(<Toast />)
    expect(reopened.queryByTestId('badge-unlock-toast')).toBeNull()
  })

  it('renders nothing without a freshly earned badge', async () => {
    mockUseMyAchievements.mockReturnValue({ data: { recentlyEarned: [] } })
    const view = await render(<Toast placement="inline" />)

    expect(view.queryByTestId('badge-unlock-toast')).toBeNull()
  })

  // Сервер держит значок в `recentlyEarned` сутки. «Перезагрузка страницы» в тесте —
  // пустая память процесса при том же хранилище.
  describe('значок объявляется один раз (#5291)', () => {
    const reload = () => __resetSeenAwardsMemoryForTests()

    it('значок выдан сейчас → тост есть', async () => {
      mockUseMyAchievements.mockReturnValue({ data: { recentlyEarned: [badge(20, 'Городская серия')] } })
      const view = await render(<Toast placement="inline" />)

      expect(view.getByText('Городская серия')).toBeTruthy()
    })

    it('значок уже показан → после перезагрузки на финале другого квеста тоста нет', async () => {
      mockUseMyAchievements.mockReturnValue({ data: { recentlyEarned: [badge(21, 'Городская серия')] } })
      const first = await render(<Toast placement="inline" />)
      expect(first.getByText('Городская серия')).toBeTruthy()
      await first.unmount()

      reload()
      const second = await render(<Toast placement="inline" />)
      expect(second.queryByTestId('badge-unlock-toast')).toBeNull()

      reload()
      const profile = await render(<Toast />)
      expect(profile.queryByTestId('badge-unlock-toast')).toBeNull()
    })

    it('тот же значок, выданный заново, — новое событие', async () => {
      mockUseMyAchievements.mockReturnValue({ data: { recentlyEarned: [badge(22, 'Адвент')] } })
      const first = await render(<Toast placement="inline" />)
      expect(first.getByText('Адвент')).toBeTruthy()
      await first.unmount()

      reload()
      mockUseMyAchievements.mockReturnValue({
        data: { recentlyEarned: [badge(22, 'Адвент', '2026-12-23T09:00:00Z')] },
      })
      const second = await render(<Toast placement="inline" />)
      expect(second.getByText('Адвент')).toBeTruthy()
    })

    it('показанное одному пользователю не скрывает значок другого на том же устройстве', async () => {
      mockUseMyAchievements.mockReturnValue({ data: { recentlyEarned: [badge(23, 'Два региона')] } })
      const first = await render(<Toast />)
      expect(first.getByText('Два региона')).toBeTruthy()
      await first.unmount()

      reload()
      mockOwner.mockReturnValue('1')
      const second = await render(<Toast />)
      expect(second.getByText('Два региона')).toBeTruthy()
    })

    it('ушёл до смены значка → непоказанный значок остаётся новым', async () => {
      mockUseMyAchievements.mockReturnValue({
        data: { recentlyEarned: [badge(25, 'Два региона'), badge(26, 'Первый квест')] },
      })
      const first = await render(<Toast placement="inline" />)
      expect(first.getByText('Два региона')).toBeTruthy()
      await first.unmount()

      reload()
      const second = await render(<Toast />)
      expect(second.getByText('Первый квест')).toBeTruthy()
    })

    it('память ещё читается → тоста нет, прочитана → новый значок объявлен', async () => {
      reload()
      let finishRead: (raw: string | null) => void = () => {}
      jest.mocked(AsyncStorage.getItem).mockImplementationOnce(
        () => new Promise((resolve) => { finishRead = resolve }),
      )
      mockUseMyAchievements.mockReturnValue({ data: { recentlyEarned: [badge(27, 'Два региона')] } })
      const view = await render(<Toast placement="inline" />)
      expect(view.queryByTestId('badge-unlock-toast')).toBeNull()

      await act(async () => { finishRead(null) })
      expect(view.getByText('Два региона')).toBeTruthy()
    })

    it('пользователь не известен → тоста нет', async () => {
      mockOwner.mockReturnValue(null)
      mockUseMyAchievements.mockReturnValue({ data: { recentlyEarned: [badge(24, 'Два региона')] } })
      const view = await render(<Toast placement="inline" />)

      expect(view.queryByTestId('badge-unlock-toast')).toBeNull()
    })
  })
})
