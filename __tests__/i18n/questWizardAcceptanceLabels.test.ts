import { questsGenerated1 as be } from '@/i18n/locales/be/generated/quests_01'
import { questsGenerated1 as en } from '@/i18n/locales/en/generated/quests_01'
import { questsGenerated1 as pl } from '@/i18n/locales/pl/generated/quests_01'
import { questsGenerated1 as ru } from '@/i18n/locales/ru/generated/quests_01'
import { questsGenerated1 as uk } from '@/i18n/locales/uk/generated/quests_01'

describe('quest UI copy (#5329)', () => {
  it('uses feminine forms for BE points and masculine forms for intro/finale', () => {
    const prefix = 'components.quests.questStepState' as const
    expect(be[`${prefix}.state.done`]).toBe('пройдзена')
    expect(be[`${prefix}.state.current`]).toBe('бягучая')
    expect(be[`${prefix}.state.available`]).toBe('даступна')
    expect(be[`${prefix}.state.pending`]).toBe('адкладзена, чакае адказу')
    expect(be[`${prefix}.stateM.current`]).toBe('бягучы')
    expect(be[`${prefix}.stateM.available`]).toBe('даступны')
  })
  it.each([ru, be, uk, pl, en])('keeps the minimum length in neutral free-answer copy', catalog => {
    for (const [key, value] of Object.entries(catalog)) {
      if (!key.includes('questWizardStepCard.freeTextNote')) continue
      expect(value).toContain('{{count}}')
      expect(value).not.toMatch(/опиши, что видишь|апішы, што бачыш|опиши, що бачиш|opisz, co widzisz|describe what you see/i)
    }
  })
})


describe('quest upgrade durable validation copy (#5236)', () => {
  it.each([ru, be, uk, pl, en])('has a separate retry instruction for cache validation in every locale', catalog => {
    expect(catalog['questUpgrade.cacheValidationFailed'].length).toBeGreaterThan(30)
    expect(catalog['questUpgrade.cacheValidationFailed']).not.toBe(catalog['questUpgrade.draftSaveFailed'])
  })
})
