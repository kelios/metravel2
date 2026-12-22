/**
 * Regression test for F-2: поля Имя/Фамилия и соцсети оставались пустыми
 * при открытии формы редактирования профиля, хотя профиль содержит значения.
 *
 * Причина: guard `if (hasUnsavedChangesRef.current) return` блокировал
 * первичную гидрацию, т.к. пустая форма считалась «грязной» относительно
 * непустого профиля. Фикс: добавлен hydratedRef, условие стало
 * `if (hydratedRef.current && hasUnsavedChangesRef.current) return`.
 */
import { act, renderHook, waitFor } from '@testing-library/react'
import { useSettingsProfileForm } from '@/hooks/useSettingsProfileForm'
import { showToast } from '@/utils/toast'
import { openExternalUrl } from '@/utils/externalLinks'
import { updateUserProfile } from '@/api/user'
import { createQueryWrapper } from '../helpers/testQueryClient'

// Хук использует React Query (useMyTelegramLink) — нужен QueryClientProvider.
const withQueryClient = () => ({ wrapper: createQueryWrapper().Wrapper })

// Мокаем только сетевые зависимости и чистые нормализаторы из api/user.
jest.mock('@/api/user', () => ({
  updateUserProfile: jest.fn(),
  // normalizeAvatar используется внутри хука — реализуем идентично оригиналу
  normalizeAvatar: (raw: unknown): string | null => {
    const str = String(raw ?? '').trim()
    if (!str) return null
    const lower = str.toLowerCase()
    if (lower === 'null' || lower === 'undefined') return null
    return str
  },
  normalizeProfileName: (raw: unknown): string => {
    const str = String(raw ?? '').trim()
    if (!str) return ''
    const lower = str.toLowerCase()
    if (lower === 'null' || lower === 'undefined') return ''
    if (str === 'https://metravel.by/Юлия') return 'Юлия'
    return str
  },
}))

let mockOwner: string | null = '42'
let mockGeneration = 0
const mockTelegram = { telegramUsername: 'a-synthetic', telegramVerified: false, preferredMessenger: null as null | 'telegram' }
const mockTelegramMutate = jest.fn()
const mockStartTelegram = jest.fn()
const mockConfirmTelegram = jest.fn()
jest.mock('@/stores/authStore', () => ({
  useAuthStore: { getState: () => ({ isAuthenticated: mockOwner !== null, userId: mockOwner }) },
  getAuthSessionGeneration: () => mockGeneration,
}))
jest.mock('@/hooks/useTelegramLinkApi', () => ({
  useMyTelegramLink: () => ({ data: mockOwner ? mockTelegram : undefined, isLoading: false }),
  useUpdateTelegramLink: () => ({ mutate: mockTelegramMutate, isPending: false }),
  useStartTelegramAuth: () => ({ mutate: mockStartTelegram, isPending: false }),
  useConfirmTelegramAuth: () => ({ mutate: mockConfirmTelegram, isPending: false }),
}))
jest.mock('@/utils/externalLinks', () => ({ openExternalUrl: jest.fn().mockResolvedValue(true) }))
jest.mock('@/utils/toast', () => ({
  showToast: jest.fn(),
}))

jest.mock('@/api/client', () => ({
  ApiError: class ApiError extends Error {},
}))

// Минимальный валидный объект профиля
function makeProfile(overrides: Record<string, unknown> = {}) {
  return {
    id: 1,
    user: 42,
    username: 'testuser',
    first_name: 'Юлия',
    last_name: 'Савран',
    avatar: null,
    youtube: 'https://youtube.com/@test',
    instagram: 'https://instagram.com/test',
    twitter: 'https://twitter.com/test',
    vk: 'https://vk.com/test',
    email_notify_comments: true,
    email_notify_messages: false,
    ...overrides,
  }
}

function makeArgs(profileOverride?: Record<string, unknown> | null) {
  return {
    userId: '42',
    username: 'testuser',
    profile: profileOverride === null ? null : makeProfile(profileOverride ?? {}),
    setProfile: jest.fn(),
    setAvatarPreviewUrl: jest.fn(),
  }
}

describe('useSettingsProfileForm — regression F-2', () => {
  beforeEach(() => {
    jest.clearAllMocks()
  })

  // ─── Тест 1: гидрация из непустого профиля ───────────────────────────────
  it('гидрирует поля из profile при первом рендере (главный regression)', async () => {
    const args = makeArgs()
    const { result } = renderHook(() => useSettingsProfileForm(args), withQueryClient())

    await waitFor(() => {
      expect(result.current.firstName).toBe('Юлия')
    })

    expect(result.current.lastName).toBe('Савран')
    expect(result.current.youtube).toBe('https://youtube.com/@test')
    expect(result.current.instagram).toBe('https://instagram.com/test')
    expect(result.current.twitter).toBe('https://twitter.com/test')
    expect(result.current.vk).toBe('https://vk.com/test')
  })

  // ─── Тест 2: гидрация при асинхронном приходе profile ────────────────────
  it('заполняет поля, когда profile приходит асинхронно (null → object)', async () => {
    // Сначала profile=null — имитирует загрузку
    const args = makeArgs(null)
    const { result, rerender } = renderHook(
      (props: ReturnType<typeof makeArgs>) => useSettingsProfileForm(props),
      { initialProps: args, ...withQueryClient() },
    )

    // На старте поля пустые
    expect(result.current.firstName).toBe('')
    expect(result.current.lastName).toBe('')

    // Профиль «загрузился»
    const argsWithProfile = makeArgs()
    rerender(argsWithProfile)

    await waitFor(() => {
      expect(result.current.firstName).toBe('Юлия')
    })

    expect(result.current.lastName).toBe('Савран')
    expect(result.current.youtube).toBe('https://youtube.com/@test')
    expect(result.current.instagram).toBe('https://instagram.com/test')
    expect(result.current.twitter).toBe('https://twitter.com/test')
    expect(result.current.vk).toBe('https://vk.com/test')
  })

  // ─── Тест 3: несохранённый ввод НЕ затирается при refresh profile ─────────
  it('не затирает несохранённый ввод при повторном refresh profile', async () => {
    const args = makeArgs()
    const { result, rerender } = renderHook(
      (props: ReturnType<typeof makeArgs>) => useSettingsProfileForm(props),
      { initialProps: args, ...withQueryClient() },
    )

    // Дожидаемся первичной гидрации
    await waitFor(() => {
      expect(result.current.firstName).toBe('Юлия')
    })

    // Пользователь редактирует поле
    act(() => {
      result.current.setFirstName('Новое имя')
    })

    expect(result.current.firstName).toBe('Новое имя')

    // Refresh профиля (напр. после upload аватара): тот же профиль приходит заново
    const refreshedArgs = {
      ...args,
      profile: makeProfile({ avatar: 'https://metravel.by/media/new-avatar.jpg' }),
    }
    rerender(refreshedArgs)

    // Небольшая пауза для эффекта
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0))
    })

    // Несохранённое значение НЕ должно было затереться
    expect(result.current.firstName).toBe('Новое имя')
  })

  // ─── Тест 4 (опц.): email-тоглы гидрируются из profile ──────────────────
  it('гидрирует email-тоглы из profile.email_notify_*', async () => {
    const args = makeArgs({
      email_notify_comments: true,
      email_notify_messages: false,
    })
    const { result } = renderHook(() => useSettingsProfileForm(args), withQueryClient())

    await waitFor(() => {
      expect(result.current.emailNotifyComments).toBe(true)
    })

    expect(result.current.emailNotifyMessages).toBe(false)

    // Проверяем обратную комбинацию
    const args2 = makeArgs({
      email_notify_comments: false,
      email_notify_messages: true,
    })
    const { result: result2 } = renderHook(() => useSettingsProfileForm(args2), withQueryClient())

    await waitFor(() => {
      expect(result2.current.emailNotifyComments).toBe(false)
    })
    expect(result2.current.emailNotifyMessages).toBe(true)
  })
})


describe('useSettingsProfileForm — mutation field ownership (#2691)', () => {
  beforeEach(() => {
    jest.clearAllMocks()
  })

  it('commits only submitted profile fields from a late full response', async () => {
    const args = makeArgs({ language: 'en' })
    const saved = makeProfile({ first_name: 'Updated', language: 'pl' })
    jest.mocked(updateUserProfile).mockResolvedValueOnce(saved)
    const { result } = renderHook(() => useSettingsProfileForm(args), withQueryClient())

    act(() => result.current.setFirstName('Updated'))
    await act(async () => { await result.current.saveProfile() })

    expect(updateUserProfile).toHaveBeenCalledWith('42', {
      first_name: 'Updated',
      last_name: 'Савран',
      youtube: 'https://youtube.com/@test',
      instagram: 'https://instagram.com/test',
      twitter: 'https://twitter.com/test',
      vk: 'https://vk.com/test',
      email_notify_comments: true,
      email_notify_messages: false,
    }, expect.any(Function))
    expect(args.setProfile).toHaveBeenCalledWith(saved, [
      'first_name', 'last_name', 'youtube', 'instagram', 'twitter', 'vk',
      'email_notify_comments', 'email_notify_messages',
    ])
    expect(args.setProfile.mock.calls[0][1]).not.toContain('language')
    expect(args.setProfile.mock.calls[0][1]).not.toContain('avatar')
  })

  it('commits only notification fields from a late full response', async () => {
    const args = makeArgs({ language: 'en' })
    const saved = makeProfile({ email_notify_comments: false, language: 'pl' })
    jest.mocked(updateUserProfile).mockResolvedValueOnce(saved)
    const { result } = renderHook(() => useSettingsProfileForm(args), withQueryClient())

    act(() => result.current.handleEmailNotifyCommentsChange(false))
    await waitFor(() => expect(args.setProfile).toHaveBeenCalledTimes(1))

    expect(updateUserProfile).toHaveBeenCalledWith('42', {
      email_notify_comments: false,
      email_notify_messages: false,
    }, expect.any(Function))
    expect(args.setProfile).toHaveBeenCalledWith(saved, [
      'email_notify_comments', 'email_notify_messages',
    ])
  })
})


describe('#4807 profile form owner scope', () => {
  const changeOwner = (owner: string | null) => { mockOwner = owner; mockGeneration += 1 }
  beforeEach(() => {
    jest.clearAllMocks()
    mockOwner = '42'
    mockGeneration = 0
    mockTelegram.telegramUsername = 'a-synthetic'
  })
  afterEach(() => { mockOwner = '42'; mockGeneration = 0 })

  it('clears private text and Telegram draft on A to B and guest', async () => {
    const a = makeArgs({ first_name: 'Synthetic A' })
    const { result, rerender } = renderHook((props: ReturnType<typeof makeArgs>) => useSettingsProfileForm(props), { initialProps: a, ...withQueryClient() })
    expect(result.current.firstName).toBe('Synthetic A')
    act(() => {
      result.current.setFirstName('Draft A')
      result.current.setTelegramUsername('draft-a')
    })
    changeOwner('43')
    mockTelegram.telegramUsername = 'b-synthetic'
    const b = { ...a, userId: '43', profile: makeProfile({ user: 43, first_name: 'Synthetic B' }) }
    rerender(b)
    expect(result.current.firstName).toBe('Synthetic B')
    expect(result.current.telegramUsername).toBe('b-synthetic')
    expect(result.current.hasUnsavedChanges).toBe(false)
    expect(result.current.telegramUsernameDirty).toBe(false)
    changeOwner(null)
    rerender({ ...a, userId: null, profile: null } as unknown as typeof a)
    expect(result.current.firstName).toBe('')
    expect(result.current.telegramUsername).toBe('')
    changeOwner('42')
    mockTelegram.telegramUsername = 'a-synthetic'
    rerender(a)
    expect(result.current.firstName).toBe('Synthetic A')
    expect(result.current.telegramUsername).toBe('a-synthetic')
  })

  it('rejects a stale A handler after returning to A and does not hydrate B with A response', async () => {
    const a = makeArgs({ first_name: 'Synthetic A' })
    const { result, rerender } = renderHook((props: ReturnType<typeof makeArgs>) => useSettingsProfileForm(props), { initialProps: a, ...withQueryClient() })
    act(() => result.current.setFirstName('Draft A'))
    const stale = result.current.saveProfile
    changeOwner('43')
    rerender({ ...a, userId: '43' }) // cached A response must not be used by B
    expect(result.current.firstName).toBe('')
    await act(async () => { await result.current.saveProfile() })
    expect(updateUserProfile).not.toHaveBeenCalled()
    changeOwner('42')
    rerender(a)
    expect(result.current.firstName).toBe('Synthetic A')
    await act(async () => { await stale() })
    expect(updateUserProfile).not.toHaveBeenCalled()
  })

  it('drops a pending Telegram token/link callback and previous owner update on switching', async () => {
    const a = makeArgs()
    const { result, rerender } = renderHook((props: ReturnType<typeof makeArgs>) => useSettingsProfileForm(props), { initialProps: a, ...withQueryClient() })
    act(() => {
      result.current.setTelegramUsername('draft-a')
    })
    act(() => {
      result.current.saveTelegramUsername()
      result.current.startTelegramAuth()
    })
    const [update, updateCallbacks] = mockTelegramMutate.mock.calls[0]
    const [startScope, startCallbacks] = mockStartTelegram.mock.calls[0]
    expect(update.input).toEqual({ telegramUsername: 'draft-a' })
    expect(update.scope.owner).toBe('42')
    expect(startScope.isCurrent()).toBe(true)
    changeOwner('43')
    mockTelegram.telegramUsername = 'b-synthetic'
    rerender({ ...a, userId: '43', profile: makeProfile({ user: 43 }) })
    expect(update.scope.isCurrent()).toBe(false)
    expect(() => startScope.beforeFetch()).toThrow('Settings owner changed')
    await act(async () => {
      updateCallbacks.onSuccess()
      await startCallbacks.onSuccess({ deeplink: 'https://t.me/metravel_bot?start=synthetic-a' })
    })
    expect(openExternalUrl).not.toHaveBeenCalled()
    expect(showToast).not.toHaveBeenCalled()
    expect(result.current.telegramAwaitingConfirm).toBe(false)
    expect(result.current.telegramUsername).toBe('b-synthetic')
    act(() => result.current.confirmTelegramAuth())
    expect(mockConfirmTelegram).not.toHaveBeenCalled()
  })

  it('does not apply pending A result or toast after switching to B', async () => {
    const a = makeArgs({ first_name: 'Synthetic A' })
    const { result, rerender } = renderHook((props: ReturnType<typeof makeArgs>) => useSettingsProfileForm(props), { initialProps: a, ...withQueryClient() })
    let resolve!: (value: ReturnType<typeof makeProfile>) => void
    jest.mocked(updateUserProfile).mockReturnValueOnce(new Promise((done) => { resolve = done }))
    act(() => result.current.setFirstName('Draft A'))
    let pending!: Promise<void>
    act(() => { pending = result.current.saveProfile() })
    expect(result.current.profileSaving).toBe(true)
    const beforeFetch = jest.mocked(updateUserProfile).mock.calls[0][2]!
    expect(() => beforeFetch()).not.toThrow()
    changeOwner('43')
    mockTelegram.telegramUsername = 'b-synthetic'
    const b = { ...makeArgs({ user: 43, first_name: 'Synthetic B' }), userId: '43' }
    rerender(b)
    expect(result.current.profileSaving).toBe(false)
    expect(() => beforeFetch()).toThrow('Settings owner changed')
    expect(result.current.firstName).toBe('Synthetic B')
    await act(async () => { resolve(makeProfile({ first_name: 'Draft A' })); await pending })
    expect(a.setProfile).not.toHaveBeenCalled()
    expect(b.setProfile).not.toHaveBeenCalled()
    expect(showToast).not.toHaveBeenCalled()
  })
})
