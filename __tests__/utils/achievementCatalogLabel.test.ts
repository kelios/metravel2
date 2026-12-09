import { achievementCatalogLabel } from '@/utils/achievementCatalogLabel'
import { getActiveLocale } from '@/i18n'

jest.mock('@/i18n', () => ({ getActiveLocale: jest.fn() }))

const activeLocale = jest.mocked(getActiveLocale)

describe('achievement catalog UI labels (#3712)', () => {
  it('localizes Polish stock titles, progression copy and character gear', () => {
    activeLocale.mockReturnValue('pl')
    expect(achievementCatalogLabel('Эксперт')).toBe('Ekspert')
    expect(achievementCatalogLabel('Читайте маршруты и сохраняйте понравившиеся путешествия.'))
      .toBe('Czytaj opisy tras i zapisuj podróże, które Ci się podobają.')
    expect(achievementCatalogLabel('Ошейник')).toBe('Obroża')
  })

  it('does not rewrite API-provided custom or already localized content', () => {
    activeLocale.mockReturnValue('pl')
    expect(achievementCatalogLabel('Краевед')).toBe('Краевед')
    expect(achievementCatalogLabel('Podróżnik')).toBe('Podróżnik')
    activeLocale.mockReturnValue('ru')
    expect(achievementCatalogLabel('Эксперт')).toBe('Эксперт')
  })
})
