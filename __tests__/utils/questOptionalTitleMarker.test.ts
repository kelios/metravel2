import { hasQuestOptionalTitleMarker } from '@/utils/questOptionalTitleMarker'

// Названия — реальные, из точек с ролью `optional` на проде и в переводах
// (22.12.2026, #5273). Новая формулировка переводчика добавляется сюда строкой
// вместе с фразой в `utils/questOptionalTitleMarker.js`.
const MARKED: Record<string, string[]> = {
  ru: ['Перекус по желанию: кофейня «Какао»', 'Башня — опционально', 'Музей (не обязательно)'],
  be: ['Перакус па жаданні: кавярня «Какао»', 'Вежа (неабавязкова)'],
  uk: ['Перекус за бажанням: кав’ярня «Какао»', "Вежа (необов'язково)"],
  en: ['Snack if you like: «Какао» (Kakao) café', 'Inside — If You Like', 'Tower (optional)'],
  pl: [
    'Przekąska, jeśli chcesz: kawiarnia «Какао» (Kakao)',
    'W środku — jeśli chcesz',
    'Centrum Zamenhofa — dla chętnych',
    'Stary cmentarz żydowski — punkt dla chętnych',
    'Chan Ibrahima — zajazd mistrzów (dla chętnych)',
    '4. Przerwa na planie (jeśli masz ochotę)',
    'Dom Baśni wewnątrz twierdzy (dobrowolnie)',
    'Wieża (opcjonalnie)',
    'Punkt opcjonalny',
    'Wieża — nieobowiązkowa',
  ],
}

// Привал без слов о необязательности и обычная проза: плашка роли остаётся.
const UNMARKED = [
  'Привал под крышей мельницы',
  'Прывал пад дахам млына',
  'Привал під дахом млина',
  'Popas pod dachem młyna',
  'A Break Under the Mill Roof',
  'Warsztaty dla chętnych fotografów',
  'Warsztaty dla chętnych',
  'Optionality museum',
  'Башня',
]

describe('hasQuestOptionalTitleMarker (#5273)', () => {
  it.each(Object.entries(MARKED).flatMap(([locale, titles]) => titles.map((title) => ({ locale, title }))))(
    '$locale: пометка в названии распознана — $title',
    ({ title }) => {
      expect(hasQuestOptionalTitleMarker(title)).toBe(true)
    },
  )

  it.each(UNMARKED)('название без пометки остаётся без неё — %s', (title) => {
    expect(hasQuestOptionalTitleMarker(title)).toBe(false)
  })

  it('пустое и нестроковое название пометкой не считается', () => {
    expect(hasQuestOptionalTitleMarker('')).toBe(false)
    expect(hasQuestOptionalTitleMarker(null)).toBe(false)
    expect(hasQuestOptionalTitleMarker(undefined)).toBe(false)
  })
})
