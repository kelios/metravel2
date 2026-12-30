import {
  stripToDescription,
  formatViewCount,
} from '@/components/travel/utils/travelHelpers'

// NOTE: tests focus on behavior, not implementation details.

describe('travelHelpers', () => {

  it('strips html to plain description with fallback', () => {
    expect(stripToDescription(undefined)).toContain('Найди место')

    const html = '<style>.x{}</style><div>Hello <b>world</b></div>'
    expect(stripToDescription(html, 200)).toBe('Hello world')
    expect(stripToDescription('<p>Проверьте вы.</p><p>Ищите новый маршрут</p>', 200)).toBe(
      'Проверьте вы. Ищите новый маршрут',
    )

    const onlyTags = '<div><br/></div>'
    expect(stripToDescription(onlyTags)).toContain('Найди место')
  })

  // #1457: компактная единица берётся из локали интерфейса (дефолт — русский),
  // раскладка по всем пяти локалям — в __tests__/i18n/compactNumberCallSites.test.tsx
  it('formats view counts', () => {
    expect(formatViewCount(999)).toBe('999')
    expect(formatViewCount(1000)).toBe('1\u00a0тыс.')
    expect(formatViewCount(12500)).toBe('12,5\u00a0тыс.')
    expect(formatViewCount(1000000)).toBe('1\u00a0млн')
  })
})
