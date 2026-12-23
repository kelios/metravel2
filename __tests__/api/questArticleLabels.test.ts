import { apiClient } from '@/api/client'
import { fetchQuestArticleCityLabels } from '@/api/questArticleLabels'
import { localizeArticleQuestMatches, type ArticleQuestMatch } from '@/utils/articleQuestLabels'
import type { QuestMeta } from '@/utils/questAdapters'

jest.mock('@/api/client', () => ({ apiClient: { get: jest.fn() } }))
const get = jest.mocked(apiClient.get)
const base = { id: 17, quest_id: 'selected', city_id: '7', title: 'Wybrany quest', city_name_localized: 'Miasto',
  content_locale: 'pl', served_locales: ['pl', 'ru'], is_completed_by_me: true, user_rating: 5 }

const match = (id: string, numericId: number, distanceKm: number): ArticleQuestMatch => ({
  quest: { id, numericId, cityId: '7', title: 'Русский квест', cityName: 'Город', contentLocale: 'ru',
    availableLocales: ['ru', 'pl'], durationMin: 90, cover: 'cover.jpg' } as QuestMeta,
  distanceKm,
})

describe('#4628 article quest label projection', () => {
  beforeEach(() => get.mockReset())
  it('fetches anonymous fresh city metadata with explicit content and served locale, no private fields', async () => {
    get.mockResolvedValue([base,
      { ...base, id: 20, quest_id: 'unserved', served_locales: ['ru'] },
      { ...base, id: 21, quest_id: 'fallback', content_locale: 'ru' },
      { ...base, id: 22, quest_id: 'foreign-city', city_id: '9' },
      { ...base, id: 23, quest_id: 'blank', title: ' ' },
    ])
    const signal = new AbortController().signal
    expect(await fetchQuestArticleCityLabels(7, 'pl', signal)).toEqual([
      { numericId: 17, questId: 'selected', cityId: '7', title: 'Wybrany quest', cityName: 'Miasto', locale: 'pl' },
    ])
    expect(get).toHaveBeenCalledWith('/quests/by-city/7/?lang=pl', undefined, { skipAuth: true, cache: 'no-store', signal })
  })

  it('preserves selected order, distance, duration and media, and retains Russian when identity/proof is missing', async () => {
    get.mockResolvedValue([base, { ...base, id: 19, quest_id: 'other' }])
    const labels = await fetchQuestArticleCityLabels(7, 'pl')
    const matches = [match('selected', 17, 0), match('untranslated', 18, 19.2), match('other', 99, 50)]
    const localized = localizeArticleQuestMatches(matches, labels, 'pl')
    expect(localized.map(row => row.quest.id)).toEqual(['selected', 'untranslated', 'other'])
    expect(localized.map(row => row.distanceKm)).toEqual([0, 19.2, 50])
    expect(localized[0]).toMatchObject({ routeLocale: 'pl', russianFallback: false, quest: {
      title: 'Wybrany quest', cityName: 'Miasto', contentLocale: 'pl', durationMin: 90, cover: 'cover.jpg', servedLocales: ['pl'],
    } })
    expect(localized.slice(1).map(row => [row.quest.title, row.russianFallback, row.routeLocale])).toEqual([
      ['Русский квест', true, undefined], ['Русский квест', true, undefined],
    ])
    expect(localizeArticleQuestMatches(matches, [...labels, labels[0]], 'pl')[0].russianFallback).toBe(true)
    expect(localizeArticleQuestMatches(matches, labels, 'en').every(row => row.russianFallback)).toBe(true)
    expect(localizeArticleQuestMatches(matches, labels, 'ru')).toBe(matches)
  })

  it('does not silently fall back to a cache or request invalid identities', async () => {
    await expect(fetchQuestArticleCityLabels(0, 'pl')).rejects.toThrow('Invalid quest city identity')
    expect(get).not.toHaveBeenCalled()
    get.mockRejectedValue(new Error('offline'))
    await expect(fetchQuestArticleCityLabels(7, 'pl')).rejects.toThrow('offline')
    expect(get).toHaveBeenCalledTimes(1)
  })
})
