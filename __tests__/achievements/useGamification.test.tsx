// __tests__/achievements/useGamification.test.tsx
// React Query hooks для геймификации-2 (Sprint 10, AC #375): прогрессия,
// персонаж и выбор пути. Закрывает явный пробел прошлого ревью — хуки не были
// покрыты. Проверяем enabled-гейт по auth, проброс userId, и что мутация
// useChooseCharacterPath кладёт результат в кэш персонажа и шлёт аналитику.

import React from 'react'
import { renderHook, waitFor } from '@testing-library/react-native'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

jest.mock('@/api/gamification')
jest.mock('@/utils/gamificationAnalytics', () => ({
  trackPathChosen: jest.fn(),
}))
const mockLocaleRef = { value: 'ru' as 'ru' | 'pl' | 'en' }
jest.mock('@/i18n/useLocaleRevision', () => ({
  useLocaleRevision: () => mockLocaleRef.value,
}))

// useMyGamificationProgress/useMyCharacter (and the *user* variants) wait for the
// consolidated /achievements/me/ resp. /user/{id}/ response before deciding whether
// to fire separate requests. Mock both hooks to immediately resolve with no embedded
// progression/character so the hooks fall back to their own fetches.
jest.mock('@/hooks/useAchievementsApi', () => ({
  useMyAchievements: jest.fn(),
  useUserAchievements: jest.fn(),
}))

const isAuthenticatedRef = { value: true }
// #1831: личные ключи геймификации несут владельца, поэтому мок стора обязан
// отдавать `userId` — иначе ключ собрался бы с `undefined`, и набор проверял бы
// не тот ключ, по которому ходит приложение.
const OWNER = 'owner-1'
jest.mock('@/stores/authStore', () => {
  const getState = () => ({isAuthenticated:isAuthenticatedRef.value,authReady:true,userId:isAuthenticatedRef.value?OWNER:null})
  const useAuthStore = Object.assign((selector: (s: ReturnType<typeof getState>) => unknown) => selector(getState()), {getState,subscribe:()=>()=>{}})
  return {useAuthStore,getAuthSessionGeneration:()=>1}
})
jest.mock('@/utils/authTokenStore', () => ({ getSessionWriteMark:()=>1,subscribeSessionWriteMark:()=>()=>{} }))
jest.mock('@/utils/authTransition', () => ({ getAuthTransitionRevision:()=>1,subscribeAuthTransition:()=>()=>{},isAuthTransitionBlocked:()=>false,authTransitionAbort:()=>Object.assign(new Error('retired'),{name:'AbortError'}) }))


import {
  useMyGamificationProgress,
  useUserGamificationProgress,
  useMyCharacter,
  useUserCharacter,
  useChooseCharacterPath,
  useMyPlaceFirstBadges,
  useUserPlaceFirstBadges,
  useSeedGamificationFromAchievements,
} from '@/hooks/useGamification'
import {
  fetchMyGamificationProgress,
  fetchUserGamificationProgress,
  fetchMyCharacter,
  fetchUserCharacter,
  fetchMyPlaceFirstBadges,
  fetchUserPlaceFirstBadges,
  mapCharacter,
  mapProgress,
  chooseCharacterPath,
  type CharacterState,
  type GamificationProgress,
  type PlaceFirstBadge,
} from '@/api/gamification'
import { queryKeys } from '@/api/queryKeys'
import { scopeAchievementQueryKey } from '@/hooks/useAchievementOwnerScope'
import { trackPathChosen } from '@/utils/gamificationAnalytics'
import { useMyAchievements, useUserAchievements } from '@/hooks/useAchievementsApi'

const scoped = <T extends readonly unknown[]>(base:T) => scopeAchievementQueryKey(base, JSON.stringify([OWNER,1,1,1]),0)
const mockFetchProgressMe = fetchMyGamificationProgress as jest.MockedFunction<
  typeof fetchMyGamificationProgress
>
const mockFetchProgressUser = fetchUserGamificationProgress as jest.MockedFunction<
  typeof fetchUserGamificationProgress
>
const mockFetchCharMe = fetchMyCharacter as jest.MockedFunction<typeof fetchMyCharacter>
const mockFetchCharUser = fetchUserCharacter as jest.MockedFunction<
  typeof fetchUserCharacter
>
const mockChoosePath = chooseCharacterPath as jest.MockedFunction<
  typeof chooseCharacterPath
>
const mockMyAchievements = useMyAchievements as jest.Mock
const mockUserAchievements = useUserAchievements as jest.Mock
const actualGamification = jest.requireActual<typeof import('@/api/gamification')>('@/api/gamification')

const progress: GamificationProgress = {
  lines: [
    {
      slug: 'fox',
      name: 'Лисья',
      activityKind: 'reader',
      activityName: 'Читатель',
      description: null,
      visualKey: 'fox',
      level: 5,
      levelTitle: 'Мудрая лиса',
      current: 1523,
      currentLevelMin: 300,
      nextLevelMin: null,
      nextLevelTitle: null,
      isMaxLevel: true,
      progressPercent: 100,
      pointsToNext: null,
      levels: [],
      emoji: '🦊',
    },
  ],
}

const character: CharacterState = {
  id: 104,
  name: 'Лисья',
  level: 5,
  pathSlug: null,
  pathName: null,
  activePathSlug: 'fox',
  suggestedPathSlug: 'fox',
  switchUnlocked: true,
  details: [
    { slug: 'collar', name: 'Ошейник', unlocked: true, visualKey: null, minLevel: null, equipped: true },
  ],
  pendingChoice: true,
  pathOptions: [
    {
      slug: 'fox',
      name: 'Лисья',
      description: 'Ветка читателя',
      emoji: '🦊',
      score: 1523,
      level: 5,
      canSelect: true,
      lockedReason: null,
    },
  ],
  updatedAt: null,
}

let queryClient: QueryClient
const wrapper = ({ children }: { children: React.ReactNode }) => (
  <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
)

beforeEach(() => {
  jest.clearAllMocks()
  isAuthenticatedRef.value = true
  mockLocaleRef.value = 'ru'
  const consolidated = {
    data: { progressionDto: null, characterDto: null },
    isSuccess: true,
    isFetching: false,
  }
  mockMyAchievements.mockReturnValue(consolidated)
  mockUserAchievements.mockReturnValue(consolidated)
  jest.mocked(mapCharacter).mockImplementation(actualGamification.mapCharacter)
  jest.mocked(mapProgress).mockImplementation(actualGamification.mapProgress)
  queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  })
})

describe('#2697 localized consolidated reads seed neutral gamification caches', () => {
  const consolidated = (name: string, userId: number) => {
    const line = {
      slug: 'fox', name, activity_type: 'reader', activity_label: 'Reader',
      level: { level: 3, title: 'Level 3', min_score: 100 }, score: 150,
    }
    return { characterDto: { user_id: userId, active_path: line }, progressionDto: [line] }
  }

  const cases = [
    {
      label: 'own character', useHook: () => useMyCharacter(),
      source: (locale: 'ru' | 'pl') => scoped(queryKeys.achievementsMe(OWNER, locale)),
      destination: () => scoped(queryKeys.gamificationCharacterMe(OWNER)),
      expected: { id: 77, name: 'Active source' },
    },
    {
      label: 'public character', useHook: () => useUserCharacter(77),
      source: (locale: 'ru' | 'pl') => queryKeys.achievementsUser(77, OWNER, locale),
      destination: () => queryKeys.gamificationCharacterUser(77),
      expected: { id: 77, name: 'Active source' },
    },
    {
      label: 'own progression', useHook: () => useMyGamificationProgress(),
      source: (locale: 'ru' | 'pl') => scoped(queryKeys.achievementsMe(OWNER, locale)),
      destination: () => scoped(queryKeys.gamificationProgressMe(OWNER)),
      expected: { lines: [expect.objectContaining({ name: 'Active source', current: 150 })] },
    },
    {
      label: 'public progression', useHook: () => useUserGamificationProgress(77),
      source: (locale: 'ru' | 'pl') => queryKeys.achievementsUser(77, OWNER, locale),
      destination: () => queryKeys.gamificationProgressUser(77),
      expected: { lines: [expect.objectContaining({ name: 'Active source', current: 150 })] },
    },
  ]

  it.each(cases)('$label uses the active achievements locale and its update time', async ({ useHook, source, destination, expected }) => {
    mockLocaleRef.value = 'pl'
    const active = consolidated('Active source', 77)
    const updatedAt = Date.now() - 1000
    queryClient.setQueryData(source('ru'), consolidated('Wrong Russian cache', 1), { updatedAt: updatedAt - 1000 })
    queryClient.setQueryData(source('pl'), active, { updatedAt })
    mockMyAchievements.mockReturnValue({ data: active, isSuccess: true, isFetching: false, queryKey: scoped(queryKeys.achievementsMe(OWNER, 'pl')), dataUpdatedAt: updatedAt })
    mockUserAchievements.mockReturnValue({ data: active, isSuccess: true, isFetching: false })

    const { result } = await renderHook(useHook, { wrapper })

    expect(result.current.data).toMatchObject(expected)
    expect(queryClient.getQueryData(destination())).toMatchObject(expected)
    expect(queryClient.getQueryState(destination())?.dataUpdatedAt).toBe(updatedAt)
    expect(mockFetchCharMe).not.toHaveBeenCalled()
    expect(mockFetchCharUser).not.toHaveBeenCalled()
    expect(mockFetchProgressMe).not.toHaveBeenCalled()
    expect(mockFetchProgressUser).not.toHaveBeenCalled()
  })

  it('seeds empty neutral caches from the active locale without replacing existing character or progression', async () => {
    mockLocaleRef.value = 'pl'
    const active = consolidated('Active source', 77)
    const updatedAt = Date.now() - 1000
    queryClient.setQueryData(scoped(queryKeys.achievementsMe(OWNER, 'ru')), consolidated('Wrong Russian cache', 1))
    queryClient.setQueryData(scoped(queryKeys.achievementsMe(OWNER, 'pl')), active, { updatedAt })
    mockMyAchievements.mockReturnValue({ data: active, isSuccess: true, isFetching: false, queryKey: scoped(queryKeys.achievementsMe(OWNER, 'pl')), dataUpdatedAt: updatedAt })

    const { rerender } = await renderHook(() => useSeedGamificationFromAchievements(), { wrapper })

    expect(queryClient.getQueryData(scoped(queryKeys.gamificationCharacterMe(OWNER)))).toMatchObject({ id: 77, name: 'Active source' })
    expect(queryClient.getQueryState(scoped(queryKeys.gamificationCharacterMe(OWNER)))?.dataUpdatedAt).toBe(updatedAt)
    expect(queryClient.getQueryState(scoped(queryKeys.gamificationProgressMe(OWNER)))?.dataUpdatedAt).toBe(updatedAt)

    queryClient.setQueryData(scoped(queryKeys.gamificationCharacterMe(OWNER)), character)
    queryClient.setQueryData(scoped(queryKeys.gamificationProgressMe(OWNER)), progress)
    mockLocaleRef.value = 'en'
    mockMyAchievements.mockReturnValue({ data: consolidated('Other source', 88), isSuccess: true, isFetching: false, queryKey: scoped(queryKeys.achievementsMe(OWNER, 'en')), dataUpdatedAt: updatedAt })
    await rerender({})

    expect(queryClient.getQueryData(scoped(queryKeys.gamificationCharacterMe(OWNER)))).toEqual(character)
    expect(queryClient.getQueryData(scoped(queryKeys.gamificationProgressMe(OWNER)))).toEqual(progress)
  })

  it.each(['own', 'public'] as const)('keeps %s place-first author status and its neutral cache on locale change', async (scope) => {
    const badges: PlaceFirstBadge[] = [{
      id: 9, placeId: 42, placeName: 'Place', placeUrl: '/places/42',
      discoveredAt: '2026-01-15T10:00:00Z', views: 100, saves: 20, visits: 5,
      authorStatus: 'Первооткрыватель', imageUrl: null, tier: 'gold', isFresh: true,
    }]
    const fetchBadges = jest.mocked(scope === 'own' ? fetchMyPlaceFirstBadges : fetchUserPlaceFirstBadges)
    fetchBadges.mockResolvedValue(badges)
    const useBadges = () => {
      const own = useMyPlaceFirstBadges({ enabled: scope === 'own' })
      const user = useUserPlaceFirstBadges(scope === 'public' ? 77 : null)
      return scope === 'own' ? own : user
    }
    const { result, rerender } = await renderHook(useBadges, { wrapper })
    await waitFor(() => expect(result.current.isSuccess).toBe(true))

    mockLocaleRef.value = 'pl'
    await rerender({})

    expect(result.current.data?.[0].authorStatus).toBe('Первооткрыватель')
    expect(fetchBadges).toHaveBeenCalledTimes(1)
    expect(queryClient.getQueryData(scope === 'own'
      ? scoped(queryKeys.gamificationPlaceBadgesMe(OWNER))
      : queryKeys.gamificationPlaceBadgesUser(77))).toEqual(badges)
  })
})

afterEach(() => {
  queryClient.clear()
})

// ── useMyGamificationProgress ──────────────────────────────────────────────────

describe('useMyGamificationProgress', () => {
  it('fetches progression lines when authenticated', async () => {
    mockFetchProgressMe.mockResolvedValueOnce(progress)
    const { result } = await renderHook(() => useMyGamificationProgress(), { wrapper })
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(result.current.data?.lines).toHaveLength(1)
    expect(result.current.data?.lines[0].slug).toBe('fox')
    expect(mockFetchProgressMe).toHaveBeenCalledTimes(1)
  })

  it('is disabled (does not fetch) when not authenticated', async () => {
    isAuthenticatedRef.value = false
    const { result } = await renderHook(() => useMyGamificationProgress(), { wrapper })
    expect(result.current.fetchStatus).toBe('idle')
    expect(mockFetchProgressMe).not.toHaveBeenCalled()
  })
})

// ── useUserGamificationProgress ────────────────────────────────────────────────

describe('useUserGamificationProgress', () => {
  it('fetches with the given userId regardless of auth', async () => {
    isAuthenticatedRef.value = false
    mockFetchProgressUser.mockResolvedValueOnce(progress)
    const { result } = await renderHook(() => useUserGamificationProgress(77), { wrapper })
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(mockFetchProgressUser).toHaveBeenCalledWith(77)
  })

  it('is disabled when userId is null', async () => {
    const { result } = await renderHook(() => useUserGamificationProgress(null), { wrapper })
    expect(result.current.fetchStatus).toBe('idle')
    expect(mockFetchProgressUser).not.toHaveBeenCalled()
  })

  it('is disabled when userId is empty string', async () => {
    const { result } = await renderHook(() => useUserGamificationProgress(''), { wrapper })
    expect(result.current.fetchStatus).toBe('idle')
    expect(mockFetchProgressUser).not.toHaveBeenCalled()
  })
})

// ── useMyCharacter ─────────────────────────────────────────────────────────────

describe('useMyCharacter', () => {
  it('fetches the character when authenticated', async () => {
    mockFetchCharMe.mockResolvedValueOnce(character)
    const { result } = await renderHook(() => useMyCharacter(), { wrapper })
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(result.current.data?.id).toBe(104)
    expect(result.current.data?.pendingChoice).toBe(true)
  })

  it('is disabled when not authenticated', async () => {
    isAuthenticatedRef.value = false
    const { result } = await renderHook(() => useMyCharacter(), { wrapper })
    expect(result.current.fetchStatus).toBe('idle')
    expect(mockFetchCharMe).not.toHaveBeenCalled()
  })
})

// ── useUserCharacter ───────────────────────────────────────────────────────────

describe('useUserCharacter', () => {
  it('fetches with userId regardless of auth', async () => {
    isAuthenticatedRef.value = false
    mockFetchCharUser.mockResolvedValueOnce(character)
    const { result } = await renderHook(() => useUserCharacter(42), { wrapper })
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(mockFetchCharUser).toHaveBeenCalledWith(42)
  })

  it('is disabled when userId missing', async () => {
    const { result } = await renderHook(() => useUserCharacter(undefined), { wrapper })
    expect(result.current.fetchStatus).toBe('idle')
    expect(mockFetchCharUser).not.toHaveBeenCalled()
  })
})

// ── useChooseCharacterPath ─────────────────────────────────────────────────────

describe('useChooseCharacterPath', () => {
  it('POSTs the chosen line slug, writes the result into the character cache', async () => {
    const chosen: CharacterState = {
      ...character,
      pathSlug: 'fox',
      pathName: 'Лисья',
      pendingChoice: false,
      pathOptions: [],
    }
    mockChoosePath.mockResolvedValueOnce(chosen)

    const { result } = await renderHook(() => useChooseCharacterPath(), { wrapper })
    result.current.mutate({ pathSlug: 'fox' })

    await waitFor(() => expect(result.current.isSuccess).toBe(true))

    expect(mockChoosePath.mock.calls[0][0]).toEqual({ pathSlug: 'fox' })
    const cached = queryClient.getQueryData<CharacterState>(
      scoped(queryKeys.gamificationCharacterMe(OWNER)),
    )
    expect(cached?.pathSlug).toBe('fox')
    expect(cached?.pendingChoice).toBe(false)
  })

  it('tracks path_chosen analytics with the new character level', async () => {
    const chosen: CharacterState = { ...character, pathSlug: 'fox', level: 5 }
    mockChoosePath.mockResolvedValueOnce(chosen)

    const { result } = await renderHook(() => useChooseCharacterPath(), { wrapper })
    result.current.mutate({ pathSlug: 'fox' })

    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(trackPathChosen).toHaveBeenCalledWith({ pathSlug: 'fox', characterLevel: 5 })
  })

  it('surfaces the error and does not touch cache/analytics on failure', async () => {
    mockChoosePath.mockRejectedValueOnce(new Error('boom'))

    const { result } = await renderHook(() => useChooseCharacterPath(), { wrapper })
    result.current.mutate({ pathSlug: 'bird' })

    await waitFor(() => expect(result.current.isError).toBe(true))
    expect(
      queryClient.getQueryData(scoped(queryKeys.gamificationCharacterMe(OWNER))),
    ).toBeUndefined()
    expect(trackPathChosen).not.toHaveBeenCalled()
  })
})
