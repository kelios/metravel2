import { formatLegalEffectiveDate } from '@/components/legal/formatLegalEffectiveDate'
import { formatDate } from '@/i18n/format'
import { SUPPORTED_LOCALES } from '@/i18n/config'

describe('published legal civil dates #4679', () => {
  it.each(SUPPORTED_LOCALES)('preserves all five document dates in %s with an explicit month and UTC', locale => {
    for (const [raw, iso] of [
      ['29.11.2026', '2026-11-29'], ['04.10.2026', '2026-10-04'],
      ['04.10.2026', '2026-10-04'], ['21.07.2026', '2026-07-21'], ['21.07.2026', '2026-07-21'],
    ]) {
      const output = formatLegalEffectiveDate(raw, locale)
      expect(output).toBe(formatDate(`${iso}T00:00:00Z`, { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }, locale))
      expect(output).not.toBe(raw)
      expect(output).toMatch(/2026/)
    }
  })
  it('does not interpret the 4th of October as April 10 in English or invent malformed dates', () => {
    expect(formatLegalEffectiveDate('04.10.2026', 'en')).toBe('October 4, 2026')
    expect(formatLegalEffectiveDate('31.02.2026', 'en')).toBe('31.02.2026')
    expect(formatLegalEffectiveDate('04/10/2026', 'en')).toBe('04/10/2026')
  })
})
