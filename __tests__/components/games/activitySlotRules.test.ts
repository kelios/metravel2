import { manifestToGameActivities, type GameActivity, type GameMatchLevel } from '@/components/games/gameActivity'
import {
  activityMatchTier, composeSlotEntries, isActivityShownInLocale, manifestActivitiesForTravel, selectSlotActivities,
} from '@/components/games/slot/activitySlotRules'

const manifest = manifestToGameActivities(
  {
    revision: 'test',
    coloringIndexUrl: '/coloring.json',
    quizzes: [{ id: 'belarus', dataUrl: '/belarus.json', meta: {} }],
    decks: [{ id: 'kids', dataUrl: '/kids.json', pdfUrl: '/kids.pdf', meta: {} }],
    routeTasks: [{ id: 'nesvizh-mir', travelId: 201, travelSlug: 'nesvizh-i-mir', title: 'Несвиж и Мир', locale: 'ru', dataUrl: '/route.json' }],
    collections: [{ id: 'book', title: 'Книжка', pdfUrl: '/book.pdf', sheetCount: 9 }],
  },
  [
    { id: 'mir', travelId: 201, placeTitle: 'Мирский замок', previewUrl: '/mir.webp', pdfUrl: '/mir.pdf' },
    { id: 'lida', travelId: 133, placeTitle: 'Лидский замок', previewUrl: '/lida.webp', pdfUrl: '/lida.pdf' },
  ],
)
const quiz = manifest.find(activity => activity.kind === 'quiz') as GameActivity

const game = (id: string, level: GameMatchLevel | null, patch: Partial<GameActivity> = {}): GameActivity => ({
  ...quiz, id, legacyId: '', origin: 'api', match: level ? { level, targetId: '1' } : null, ...patch,
})
const ids = (items: readonly GameActivity[]) => items.map(activity => activity.id)
const kindsOf = (items: readonly GameActivity[]) => [...new Set(items.map(activity => activity.kind))]

describe('match tiers of the «В дорогу» block (#4275)', () => {
  it.each([
    ['point', 'exact'], ['travel', 'exact'], ['place', 'exact'], ['quest', 'exact'],
    ['city', 'local'], ['country', 'country'], ['universal', 'universal'],
  ] as const)('%s is the «%s» tier', (level, tier) => {
    expect(activityMatchTier(game('a', level))).toBe(tier)
  })

  it('an activity without a match level has no tier and is never shown', () => {
    expect(activityMatchTier(game('a', null))).toBeNull()
    expect(selectSlotActivities([game('a', null)], { surface: 'home', uiLocale: 'ru' }).items).toEqual([])
  })
})

describe('what the block shows (#4275)', () => {
  it('no exact or local match — no block, even when a country quiz exists', () => {
    const selection = selectSlotActivities([game('country', 'country'), game('any', 'universal')], { surface: 'article', uiLocale: 'ru' })
    expect(selection).toEqual({ items: [], hasMore: false, total: 0 })
  })

  it('a country activity joins an exact one, a universal one stays out of the article', () => {
    const selection = selectSlotActivities(
      [game('any', 'universal'), game('country', 'country'), game('sheet', 'travel')],
      { surface: 'article', uiLocale: 'ru' },
    )
    expect(ids(selection.items)).toEqual(['sheet', 'country'])
    expect(selection.hasMore).toBe(false)
  })

  it('a local match alone is enough to show the block', () => {
    expect(ids(selectSlotActivities([game('city', 'city')], { surface: 'quest', uiLocale: 'ru' }).items)).toEqual(['city'])
  })

  it('orders exact → local → country and keeps the source order inside a tier', () => {
    const selection = selectSlotActivities(
      [game('country', 'country'), game('city', 'city'), game('place', 'place'), game('point', 'point')],
      { surface: 'quest-city', uiLocale: 'ru', max: 10 },
    )
    expect(ids(selection.items)).toEqual(['place', 'point', 'city', 'country'])
  })

  it('shows three at most and reports that more exist', () => {
    const selection = selectSlotActivities(
      [game('a', 'travel'), game('b', 'travel'), game('c', 'city'), game('d', 'country')],
      { surface: 'article', uiLocale: 'ru' },
    )
    expect(ids(selection.items)).toEqual(['a', 'b', 'c'])
    expect(selection.hasMore).toBe(true)
    expect(selection.total).toBe(4)
  })

  it('a place card takes exact matches only', () => {
    expect(selectSlotActivities([game('city', 'city'), game('country', 'country')], { surface: 'place', uiLocale: 'ru' }).items).toEqual([])
    expect(ids(selectSlotActivities([game('city', 'city'), game('place', 'place')], { surface: 'place', uiLocale: 'ru' }).items)).toEqual(['place'])
  })

  it('the planner and the home page show universal activities without an anchor', () => {
    expect(ids(selectSlotActivities([game('any', 'universal')], { surface: 'trip', uiLocale: 'ru' }).items)).toEqual(['any'])
    expect(ids(selectSlotActivities([game('any', 'universal')], { surface: 'home', uiLocale: 'ru' }).items)).toEqual(['any'])
  })

  it('a quiet context shows nothing', () => {
    expect(selectSlotActivities([game('a', 'travel')], { surface: 'article', uiLocale: 'ru', quiet: true }).items).toEqual([])
  })

  it('the same activity delivered twice is shown once', () => {
    expect(ids(selectSlotActivities([game('a', 'travel'), game('a', 'city')], { surface: 'article', uiLocale: 'ru' }).items)).toEqual(['a'])
  })
})

describe('language rule (#4275)', () => {
  const text = game('text', 'travel', { contentLocale: 'ru', availableLocales: ['ru'], languageNeutral: false })
  const translated = game('translated', 'travel', { contentLocale: 'ru', availableLocales: ['ru', 'en'], languageNeutral: false })
  const pictures = game('pictures', 'travel', { languageNeutral: true })
  const sheet = game('sheet', 'travel', { kind: 'coloring', languageNeutral: false })

  it('a text activity is hidden where it has no translation', () => {
    expect(isActivityShownInLocale(text, 'en')).toBe(false)
    expect(isActivityShownInLocale(text, 'ru')).toBe(true)
    expect(isActivityShownInLocale(translated, 'en')).toBe(true)
  })

  it('language-neutral activities and coloring sheets are shown in every interface language', () => {
    expect(isActivityShownInLocale(pictures, 'pl')).toBe(true)
    expect(isActivityShownInLocale(sheet, 'pl')).toBe(true)
  })

  it('an article in English keeps the coloring sheet and drops the Russian quiz', () => {
    expect(ids(selectSlotActivities([text, sheet], { surface: 'article', uiLocale: 'en' }).items)).toEqual(['sheet'])
  })

  it('only text activities in another language — no block', () => {
    expect(selectSlotActivities([text], { surface: 'article', uiLocale: 'en' }).items).toEqual([])
  })
})

describe('first-release activities of an article (#4275)', () => {
  it('takes the manifest records bound to the article and marks them as an exact match', () => {
    const found = manifestActivitiesForTravel(manifest, 201)
    // #4272: id занятия манифеста — адрес каталога (`raskraska-<лист>`), прежний id листа — в `legacyId`.
    expect(ids(found)).toEqual(['raskraska-mir', 'nesvizh-mir'])
    expect(found.every(activity => activity.match?.level === 'travel' && activity.match.targetId === '201')).toBe(true)
    expect(ids(selectSlotActivities(found, { surface: 'article', uiLocale: 'ru' }).items)).toEqual(['raskraska-mir', 'nesvizh-mir'])
  })

  it('an article without bound records gets nothing', () => {
    expect(manifestActivitiesForTravel(manifest, 999)).toEqual([])
  })

})

describe('the language of the page the block stands on (#4275)', () => {
  const tasks = manifest.find(activity => activity.kind === 'route-tasks') as GameActivity

  it('shows a text activity written in the language of the article to a reader with another interface language', () => {
    expect(isActivityShownInLocale(tasks, 'en')).toBe(false)
    expect(isActivityShownInLocale(tasks, 'en', 'ru')).toBe(true)
    const bound = manifestActivitiesForTravel(manifest, 201)
    expect(kindsOf(selectSlotActivities(bound, { surface: 'article', uiLocale: 'en' }).items)).toEqual(['coloring'])
    expect(kindsOf(selectSlotActivities(bound, { surface: 'article', uiLocale: 'en', pageLocale: 'ru' }).items))
      .toEqual(['coloring', 'route-tasks'])
  })

  it('keeps a text activity in a third language out of the block', () => {
    expect(isActivityShownInLocale({ ...tasks, contentLocale: 'pl', availableLocales: ['pl'] }, 'en', 'ru')).toBe(false)
  })
})

describe('the city quest inside the block (#4275)', () => {
  const quest = { label: 'Мир: 2 квеста' }
  const kinds = (entries: ReturnType<typeof composeSlotEntries<typeof quest>>['entries']) =>
    entries.map(entry => (entry.type === 'quest' ? 'quest' : entry.activity.id))

  it('puts the quest after exact activities and before the country ones', () => {
    const { entries, hasMore } = composeSlotEntries([game('sheet', 'travel'), game('country', 'country')], quest)
    expect(kinds(entries)).toEqual(['sheet', 'quest', 'country'])
    expect(hasMore).toBe(false)
  })

  it('caps the block at three elements and reports the rest', () => {
    const { entries, hasMore } = composeSlotEntries(
      [game('sheet', 'travel'), game('tasks', 'travel'), game('city', 'city'), game('country', 'country')], quest,
    )
    expect(kinds(entries)).toEqual(['sheet', 'tasks', 'quest'])
    expect(hasMore).toBe(true)
  })

  it('keeps the quest named by the entry line even when exact activities alone fill the block', () => {
    const { entries, hasMore } = composeSlotEntries(
      [game('sheet', 'travel'), game('tasks', 'travel'), game('quiz', 'travel'), game('country', 'country')], quest,
    )
    expect(kinds(entries)).toEqual(['sheet', 'tasks', 'quest'])
    expect(hasMore).toBe(true)
  })

  it('lists activities alone when the city has no quest', () => {
    expect(kinds(composeSlotEntries([game('sheet', 'travel')], null).entries)).toEqual(['sheet'])
  })
})
