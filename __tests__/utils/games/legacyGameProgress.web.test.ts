import { takeLegacyGameProgress } from '@/utils/games/legacyGameProgress.web'
import { takeLegacyGameProgress as takeOnNative } from '@/utils/games/legacyGameProgress'

afterEach(() => {
  window.localStorage.clear()
  window.sessionStorage.clear()
})

describe('one-time transfer of the pre-#4274 browser keys', () => {
  it('moves route-task marks and the tab rounds into one snapshot and removes the old keys', () => {
    window.localStorage.setItem('metravel:route-tasks:v1:201:nesvizh', 'done')
    window.localStorage.setItem('metravel:route-tasks:v1:201:mir%20castle', 'skipped')
    window.localStorage.setItem('metravel:route-tasks:v1:201:broken', 'maybe')
    window.localStorage.setItem('advent-progress-storage', '{}')
    window.sessionStorage.setItem('metravel:games:v1:quiz:poland', JSON.stringify({ edition: '/poland.json', value: { index: 2, score: 1, answer: null } }))
    window.sessionStorage.setItem('metravel:games:v1:deck-round:kids', JSON.stringify({ edition: '/kids.json', value: { cursor: 3 } }))
    window.sessionStorage.setItem('metravel:games:v1:deck-view:kids', JSON.stringify({ edition: '/kids.json', value: 'round' }))
    window.sessionStorage.setItem('metravel:games:v1:quiz:world', '{ broken')

    expect(takeLegacyGameProgress()).toEqual({
      routeTasks: { '201:nesvizh': 'done', '201:mir%20castle': 'skipped' },
      activities: {
        'quiz:poland': { edition: '/poland.json', status: 'started', bestScore: null, firstCompletedAt: null, round: { index: 2, score: 1, answer: null } },
        'deck:kids': { edition: '/kids.json', status: 'started', bestScore: null, firstCompletedAt: null, round: { cursor: 3 }, view: 'round' },
      },
    })
    expect(Object.keys(window.localStorage)).toEqual(['advent-progress-storage'])
    expect(Object.keys(window.sessionStorage)).toEqual([])
    // Второй раз переносить нечего.
    expect(takeLegacyGameProgress()).toBeNull()
  })

  it('tolerates blocked storage and has nothing to move in the apps', () => {
    const blocked = { get length(): number { throw new Error('denied') }, key: () => null, getItem: () => null, removeItem: () => undefined }
    expect(takeLegacyGameProgress(blocked, blocked)).toBeNull()
    expect(takeLegacyGameProgress(null, null)).toBeNull()
    expect(takeOnNative()).toBeNull()
  })
})
