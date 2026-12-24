import { captureCatalogSession, comparedTravel, makeCatalogPreset, parseCatalogPresets, resolveCatalogPlanning, sanitizeCatalogFilter } from '@/components/listTravel/planning/catalogPlanning'
import type { Travel } from '@/types/types'

let mockOwner: string | null = null
let mockGeneration = 1
let mockTransition = 0
let mockTransitionBlocked = false
let mockMark = 1
jest.mock('@/stores/authStore', () => ({ getAuthSessionGeneration: () => mockGeneration,
  useAuthStore: { getState: () => ({ authReady: true, isAuthenticated: mockOwner !== null, userId: mockOwner }) } }))
jest.mock('@/utils/authTransition', () => ({ getAuthTransitionRevision: () => mockTransition, isAuthTransitionBlocked: () => mockTransitionBlocked }))
jest.mock('@/utils/authTokenStore', () => ({ getSessionWriteMark: () => mockMark }))

describe('local search presets and public comparison contracts', () => {
  it('only records bounded public conditions, excluding administrative/owner/GPS data (#4571)', () => {
    const filters = sanitizeCatalogFilter({ countries: [1, '2', 2, -1, null], categories: ['5', 'name'], year: '2026',
      sort: 'distance', without_car: true, duration: ['day','invalid'], user_id: 999, draftsOnly: true, moderation: 0, lat: 10, lng: 20,
      token: 'secret', allAuthorsUnpublishedOnly: true })
    expect(filters).toEqual({ countries: [1,2], categories: [5], year: '2026', sort: 'distance', without_car: true, duration: ['day'] })
    const saved = makeCatalogPreset('one', ' Ride ', filters, ' Kraków ')
    expect(parseCatalogPresets(JSON.stringify({version: 1, presets: [saved]}))).toEqual([{ id:'one', name:'Ride', filters, search:'Kraków' }])
    expect(parseCatalogPresets(JSON.stringify({version: 1, presets: [{...saved, filters: { ...filters, user_id: 5 }}, {...saved,id:'two'}]}))).toEqual([saved])
  })
  it('never applies guest scope after login or stale credential generation, no guest adoption (#4571)', () => {
    mockOwner = null; mockGeneration = 1; mockMark = 1
    const guest = captureCatalogSession(null)!
    expect(guest.key).toBe('catalog-presets:v1:guest')
    mockOwner = '42'; mockGeneration++
    expect(guest.isCurrent()).toBe(false)
    const owner = captureCatalogSession('42')!
    expect(owner.key).not.toBe(guest.key)
    mockMark++
    expect(owner.isCurrent()).toBe(false)
    expect(captureCatalogSession(null)).toBeNull()
  })
  it('refuses masked guest and same-mark ABA across auth publication', () => {
    mockOwner = null; mockGeneration = 1; mockMark = 1; mockTransition = 0; mockTransitionBlocked = false
    const guest = captureCatalogSession(null)!
    mockTransitionBlocked = true; mockTransition++
    expect(captureCatalogSession(null)).toBeNull()
    expect(guest.isCurrent()).toBe(false)
    mockTransitionBlocked = false; mockTransition++
    expect(captureCatalogSession(null, guest.sessionKey)).toBeNull()
    expect(captureCatalogSession(null)?.isCurrent()).toBe(true)
  })
  it('compares exact published ID and distinguishes unavailable metadata from zero (#4572)', () => {
    const item = { id: 8, name: 'Walk', publication_status: 'published', number_days: 0, countryName: 'PL', cityName: 'Kraków', transports: [2, '2', 3] } as Travel
    expect(comparedTravel(item, 8)).toEqual({ id: 8, title: 'Walk', days: null, geography: 'PL · Kraków', transports: [2,3] })
    expect(comparedTravel({...item, countryName:'', cityName:'', country_name:'Poland', city_name:'Kraków'} as Travel, 8)).toMatchObject({geography:'Poland · Kraków'})
    expect(comparedTravel(item, 9)).toBeNull()
    expect(comparedTravel({...item, publication_status:'draft'},8)).toBeNull()
    expect(comparedTravel({...item, transports:undefined, countryName:'',cityName:''},8)).toMatchObject({days:null,geography:null,transports:null})
  })
})

describe('place held for the /search planning panels (#4304)', () => {
  const settled = { available: true, sessionSettled: true, sessionReady: true, filter: {}, hasNamedCategoryFilters: false, resultsUsable: true, resultsLoading: false }
  const resolve = (overrides: Partial<Parameters<typeof resolveCatalogPlanning>[0]>) => resolveCatalogPlanning({ ...settled, ...overrides })
  const hidden = { planningEnabled: false, presetsPending: false, compareEnabled: false, comparePending: false }

  it('replaces the reserved place with the panels once session and results settle', () => {
    expect(resolve({ sessionSettled: false, sessionReady: false, resultsLoading: true }))
      .toEqual({ planningEnabled: false, presetsPending: true, compareEnabled: false, comparePending: true })
    expect(resolve({ resultsLoading: true })).toEqual({ planningEnabled: true, presetsPending: false, compareEnabled: false, comparePending: true })
    expect(resolve({})).toEqual({ planningEnabled: true, presetsPending: false, compareEnabled: true, comparePending: false })
  })

  it('never reserves a place for a panel that cannot appear', () => {
    const loading = { sessionSettled: false, resultsLoading: true }
    expect(resolve({ ...loading, available: false })).toEqual(hidden)
    expect(resolve({ ...loading, filter: { draftsOnly: true } })).toEqual(hidden)
    expect(resolve({ ...loading, resultsUsable: false }).comparePending).toBe(false)
    expect(resolve({ sessionReady: false })).toEqual(hidden)
    expect(resolve({ hasNamedCategoryFilters: true })).toEqual(hidden)
  })
})
