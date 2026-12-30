import { readFileSync } from 'fs'
import path from 'path'

const mockQueue = jest.fn()
const mockSend = jest.fn()
let mockAuthenticated = false
let mockAnalyticsConsent = false

jest.mock('@/utils/analytics', () => ({
  queueAnalyticsEvent: (...args: unknown[]) => mockQueue(...args),
  sendAnalyticsEvent: (...args: unknown[]) => mockSend(...args),
}))
jest.mock('@/stores/authStore', () => ({ useAuthStore: { getState: () => ({ isAuthenticated: mockAuthenticated }) } }))
jest.mock('@/utils/consent', () => ({ readConsent: () => ({ analytics: mockAnalyticsConsent }) }))

import {
  GAME_ANALYTICS_EVENTS,
  gameDurationBucket,
  gameEntrySource,
  trackGameComplete,
  trackGameCatalogFilter,
  trackGameOpen,
  trackGamePdfDownload,
  trackGameStart,
} from '@/utils/gameAnalytics'

const quiz = { activityId: 'poland', kind: 'quiz' as const, source: 'catalog' as const }
const common = { event_category: 'games', event_label: 'catalog', activity_id: 'poland', kind: 'quiz', source: 'catalog' }

beforeEach(() => {
  mockQueue.mockReset()
  mockSend.mockReset()
  mockAuthenticated = false
  mockAnalyticsConsent = false
})

describe('game analytics (#4265)', () => {
  it('queues the open, start and complete steps with the funnel parameters', () => {
    trackGameOpen(quiz, 'ru')
    trackGameStart(quiz, '/poland.json', true)
    mockAuthenticated = true
    trackGameComplete(quiz, { edition: '/poland.json', score: 7, total: 10, durationMs: 6 * 60_000, replay: false })

    expect(mockQueue.mock.calls).toEqual([
      ['game_open', { ...common, content_locale: 'ru', auth_state: 'guest' }],
      ['game_start', { ...common, edition: '/poland.json', resumed: true }],
      ['game_complete', { ...common, edition: '/poland.json', score: 7, total: 10, duration_bucket: '5_15m', replay: false, guest: false }],
    ])
    expect(mockSend).not.toHaveBeenCalled()
  })

  it('sends the PDF download with the click and omits absent score fields', () => {
    trackGamePdfDownload({ activityId: 'nesvizh', kind: 'coloring', source: 'article' }, 'sheet')
    expect(mockSend).toHaveBeenCalledWith('game_pdf_download', {
      event_category: 'games', event_label: 'article', activity_id: 'nesvizh', kind: 'coloring', source: 'article', asset: 'sheet', method: 'download',
    })
    trackGameComplete({ activityId: 'kids', kind: 'deck', source: 'catalog' }, { edition: '/kids.json', durationMs: 0, replay: true })
    expect(mockQueue.mock.calls[0][1]).not.toHaveProperty('score')
    expect(mockQueue.mock.calls[0][1]).toMatchObject({ duration_bucket: 'lt_2m', replay: true, guest: true })
  })

  it('queues catalog filters only after consent and never transmits an age value or activity identity', () => {
    trackGameCatalogFilter({ filter: 'situation', value: 'walk' }, 4)
    expect(mockQueue).not.toHaveBeenCalled()
    mockAnalyticsConsent = true
    trackGameCatalogFilter({ filter: 'situation', value: 'walk' }, 4)
    // Runtime defence as well as the typed input: an unchecked caller must not leak age.
    trackGameCatalogFilter({ filter: 'age', value: 'age-5-7' } as unknown as Parameters<typeof trackGameCatalogFilter>[0], 0)
    trackGameCatalogFilter({ filter: 'audience', value: 'age-5-7' } as unknown as Parameters<typeof trackGameCatalogFilter>[0], 0)
    trackGameCatalogFilter({ filter: 'offline', value: 'on' }, -1)
    expect(mockQueue.mock.calls).toEqual([
      ['game_catalog_filter', { event_category: 'games', event_label: 'catalog', source: 'catalog', filter: 'situation', value: 'walk', results_count: 4 }],
      ['game_catalog_filter', { event_category: 'games', event_label: 'catalog', source: 'catalog', filter: 'age', results_count: 0 }],
    ])
    expect(mockSend).not.toHaveBeenCalled()
    mockAnalyticsConsent = false
    trackGameCatalogFilter({ filter: 'reset', value: 'all' }, 10)
    expect(mockQueue).toHaveBeenCalledTimes(2)
  })

  const own = window.location.origin
  it.each([
    [`${own}/games`, 'catalog'],
    [`${own}/games/`, 'catalog'],
    [`${own}/travels/nesvizh-i-mir`, 'article'],
    [`${own}/quests`, 'direct'],
    ['https://www.google.com/games', 'direct'],
    ['', 'direct'],
    ['not a url', 'direct'],
  ])('classifies referrer %s as %s', (referrer, expected) => {
    expect(gameEntrySource(referrer)).toBe(expected)
  })

  it.each([[0, 'lt_2m'], [120_000, '2_5m'], [14 * 60_000, '5_15m'], [29 * 60_000, '15_30m'], [3_600_000, 'gte_30m']])(
    'buckets %i ms as %s', (ms, bucket) => expect(gameDurationBucket(ms)).toBe(bucket),
  )

  it('keeps the event dictionary in docs in sync with the code', () => {
    const doc = readFileSync(path.resolve(__dirname, '../../docs/features/analytics-events.md'), 'utf8')
    const section = doc.slice(doc.indexOf('## Игры и викторины'))
    const rows = [...section.matchAll(/^\| `(game_[a-z_]+)` \| ([^|]+) \|/gm)].map(([, name, state]) => [name, state.trim()])
    expect(rows).toEqual([
      ...GAME_ANALYTICS_EVENTS.map(name => [name, 'отправляется']),
      // Показ блока занятий и переход из него (#4275, #4278, #4281, #4282).
      ['game_slot_impression', 'отправляется'], ['game_slot_click', 'отправляется'],
    ])
  })
})
