import { getDogSearchSuggestion } from '@/components/listTravel/utils/dogSearchSuggestion'
import { normalizeQuickFilters } from '@/components/listTravel/utils/quickFilters'
import { i18n } from '@/i18n'

const presets = normalizeQuickFilters([{ id: 'with_dog', where: { companions: [42] } }])

describe('empty catalog dog-filter suggestion', () => {
  afterEach(async () => { await i18n.changeLanguage('ru') })

  it.each([
    ['pl', 'Kraków z psem', 'Kraków', 'Z psem'],
    ['en', 'Krakow with a dog', 'Krakow', 'With a dog'],
    ['ru', 'Краков с собакой', 'Краков', 'С собакой'],
    ['be', 'Кракаў з сабакам', 'Кракаў', 'З сабакам'],
    ['uk', 'Краків із собакою', 'Краків', 'Із собакою'],
  ])('only splits the localized exact pattern: %s', async (locale, query, city, label) => {
    await i18n.changeLanguage(locale)
    expect(getDogSearchSuggestion(query, { categories: [8] }, presets)).toEqual({ city, label, companions: [42] })
  })

  it.each(['Kraków', 'z psem', 'okolice Kraków z psem', 'Kraków i Gdańsk z psem', 'Krako z psem', 'Kraków bez psa', 'Kraków z psem jesienią', 'Unknown z psem'])(
    'does not infer ambiguous or unrelated intent: %s',
    async (query) => {
      await i18n.changeLanguage('pl')
      expect(getDogSearchSuggestion(query, {}, presets)).toBeNull()
    },
  )

  it('does not replace or broaden existing companion choices, or invent an unavailable preset', async () => {
    await i18n.changeLanguage('pl')
    expect(getDogSearchSuggestion('Kraków z psem', { companions: [99] }, presets)).toBeNull()
    expect(getDogSearchSuggestion('Kraków z psem', {}, undefined)).toBeNull()
    expect(getDogSearchSuggestion('Kraków z psem', {}, normalizeQuickFilters([
      { id: 'with_dog', where: { categories: [42] } },
    ]))).toBeNull()
  })
})
