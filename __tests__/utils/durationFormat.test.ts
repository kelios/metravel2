/**
 * #3525: длительность в минутах печатает один модуль `utils/durationFormat.js`.
 *
 * Раньше её собирали три копии — `formatTravelTime` в приложении, строка фактов
 * выбора квеста на хабе города и факт «Длительность» детальной страницы в
 * серверной проекции. Для обычных значений тексты совпадали, края расходились:
 * меньше минуты одна копия писала «< 1 мин», другая — пусто, числа шли то через
 * `formatInteger`, то сырыми. Тест держит паритет приложения и проекции на одной
 * сетке значений во всех пяти локалях и запрещает новую копию.
 */
import fs from 'node:fs'
import path from 'node:path'

import { i18n, translate } from '@/i18n'
import { formatInteger } from '@/i18n/format'
import { formatQuestDuration as formatAppQuestDuration, formatTravelTime } from '@/utils/travelTime'

const { formatDurationMinutes, formatQuestDurationMinutes } = require('@/utils/durationFormat')
const { questCityPickerFacts } = require('@/utils/questCityPicker')
const { formatQuestDuration } = require('@/scripts/lib/questWebProjection')
const { createSsgTranslator } = require('@/scripts/lib/questLocalePackage')
const { loadSsgCatalogs } = require('@/i18n/babel-inline-plugin')
const { buildQuestSeoMetadata } = require('@/utils/questSeo')

const ROOT = path.resolve(__dirname, '../..')
const LOCALES = ['ru', 'be', 'uk', 'pl', 'en'] as const
const GRID = [0, 0.5, 1, 59, 60, 90, 120] as const
const catalogs = loadSsgCatalogs(ROOT).catalogs

// Решения по краям (#3525), русская локаль. Квест без длины (0) её не показывает,
// измеренное время в пути меньше минуты — «< 1 мин»; дробь округляется до
// разбивки на часы, поэтому 59,6 мин — «1 ч», а не «60 мин».
const RU_TRAVEL = new Map<number, string>([
  [0, '< 1 мин'], [0.5, '< 1 мин'], [1, '1 мин'], [59, '59 мин'], [59.6, '1 ч'],
  [60, '1 ч'], [90, '1 ч 30 мин'], [90.4, '1 ч 30 мин'], [120, '2 ч'], [2800, '46 ч 40 мин'],
])
const RU_QUEST = new Map<number, string>([
  [0, ''], [0.5, '< 1 мин'], [1, '1 мин'], [59, '59 мин'], [60, '1 ч'], [90, '1 ч 30 мин'], [120, '2 ч'],
])

describe('#3525 один форматтер длительности', () => {
  afterEach(async () => {
    await i18n.changeLanguage('ru')
  })

  it('держит выбранное поведение на краях', () => {
    const fmt = { t: translate, formatInteger }
    for (const [minutes, text] of RU_TRAVEL) {
      expect(formatTravelTime(minutes)).toBe(text)
      expect(formatDurationMinutes(minutes, fmt)).toBe(text)
    }
    for (const [minutes, text] of RU_QUEST) expect(formatQuestDurationMinutes(minutes, fmt)).toBe(text)
    for (const absent of [null, undefined, '', 'abc', -5, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(formatQuestDurationMinutes(absent, fmt)).toBe('')
    }
    expect(formatDurationMinutes(-1, fmt)).toBe('')
    expect(formatQuestDurationMinutes('90', fmt)).toBe('1 ч 30 мин')
  })

  it.each(LOCALES)('приложение и серверная проекция печатают одно и то же (%s)', async (locale) => {
    await i18n.changeLanguage(locale)
    const ssg = createSsgTranslator(catalogs, locale)
    const appPicker = { t: translate, tp: translate, formatInteger, duration: formatAppQuestDuration }
    const integer = new Intl.NumberFormat(ssg.languageTag, { maximumFractionDigits: 0 })
    const ssgPicker = { t: ssg.t, tp: ssg.tp, formatInteger: (value: number) => integer.format(value),
      duration: (value: number) => formatQuestDuration(value, ssg) }
    const facts = (fmt: object, durationMin: number) => questCityPickerFacts(
      { questId: 'q', cityId: '1', title: 'Q', ageId: null, lengthId: null, durationMin, points: 0 }, fmt)
    for (const minutes of GRID) {
      const projection = formatQuestDuration(minutes, ssg)
      expect(formatAppQuestDuration(minutes)).toBe(projection)
      // Строка выбора квеста: экран приложения и серверный HTML.
      expect(facts(appPicker, minutes)).toBe(projection)
      expect(facts(ssgPicker, minutes)).toBe(projection)
      // Время в пути отличается от квеста только нулём: длина квеста 0 — «не указана».
      expect(formatTravelTime(minutes)).toBe(minutes === 0 ? translate('shared:utils.distanceCalculator.lessThanOneMinute') : projection)
      if (minutes > 0) expect(projection).not.toBe('')
    }
  })

  // `utils/questSeo.js` печатает длительность в meta description своими ключами
  // `seo:` и автономным RU-каталогом без `@/i18n`, поэтому общий модуль не зовёт.
  // Его текст держится равным общему, чтобы сниппет и страница не разошлись.
  it.each(LOCALES)('meta description квеста называет ту же длительность (%s)', (locale) => {
    const ssg = createSsgTranslator(catalogs, locale)
    for (const minutes of [1, 45, 59, 60, 90, 120, 145]) {
      const duration = formatQuestDuration(minutes, ssg)
      const { description } = buildQuestSeoMetadata({ title: 'Квест', cityName: 'Гомель', durationMin: minutes,
        ...(locale === 'ru' ? {} : { translate: ssg.t, translatePlural: ssg.tp, locale: ssg.languageTag }) })
      expect(description).toContain(ssg.t('seo:utils.questSeo.primerno_value1_cc8b37aa', { value1: duration }))
    }
  })

  // Обёртка не должна прятать перевод от `i18n/babel-reactive-locale-plugin.js`:
  // иначе мемо с одним `formatTravelTime` не обновится при смене языка, а вызов
  // при загрузке модуля пропустит `moduleScopeLabelGovernance`.
  it('formatTravelTime остаётся переводимым экспортом для реактивности локали', () => {
    const { localeReturningExport } = require('@/i18n/babel-reactive-locale-plugin')
    const file = path.join(ROOT, 'utils/travelTime.ts')
    expect(localeReturningExport(file, 'formatTravelTime', ROOT, 'web')).toBe(true)
    expect(localeReturningExport(file, 'formatQuestDuration', ROOT, 'web')).toBe(true)
  })

  it('ключи длительности живут только в общем модуле', () => {
    const owner = 'utils/durationFormat.js'
    const keys = [
      'shared:utils.distanceCalculator.lessThanOneMinute',
      'shared:utils.distanceCalculator.value1_min_fe6f791a',
      'shared:utils.distanceCalculator.value1_ch_3f6ab619',
      'shared:utils.distanceCalculator.value1_ch_value2_min_d6e2cc67',
    ]
    const ownerSource = fs.readFileSync(path.join(ROOT, owner), 'utf8')
    for (const key of keys) expect(ownerSource).toContain(`'${key}'`)
    const callers = ['utils/distanceCalculator.ts', 'utils/travelTime.ts', 'utils/questCityPicker.js', 'scripts/lib/questWebProjection.js']
    for (const file of callers) {
      const source = fs.readFileSync(path.join(ROOT, file), 'utf8')
      for (const key of keys) expect(source).not.toContain(key.replace(/^shared:/, ''))
      // Прежняя копия проекции печатала ключами `seo:utils.questSeo.*`.
      expect(source).not.toMatch(/questSeo\.value1_(ch|min)_/)
    }
  })

  // ROUTE-BUNDLE-001: в веб-графе модуль импортирует только `utils/travelTime.ts`
  // (квесты и карта). Импорт из `distanceCalculator.ts` (eager на поиске и в
  // списках) или из ленивого чанка выбора квеста перестраивал план слияния чанков
  // и выводил `search.html` за пин запросов (пробные сборки 29.11).
  it('в веб-графе общий модуль импортирует только travelTime', () => {
    const importers: string[] = []
    const walk = (dir: string) => {
      for (const entry of fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true })) {
        const rel = path.join(dir, entry.name)
        if (entry.isDirectory()) walk(rel)
        else if (/\.(tsx?|jsx?|mjs|cjs)$/.test(entry.name) && !/^utils\/durationFormat\./.test(rel)
          && /durationFormat['"]/.test(fs.readFileSync(path.join(ROOT, rel), 'utf8'))) importers.push(rel)
      }
    }
    for (const dir of ['app', 'components', 'screens', 'hooks', 'utils', 'services', 'api', 'i18n', 'context', 'stores']) {
      if (fs.existsSync(path.join(ROOT, dir))) walk(dir)
    }
    expect(importers).toEqual(['utils/travelTime.ts'])
    expect(fs.readFileSync(path.join(ROOT, 'scripts/lib/questWebProjection.js'), 'utf8')).toMatch(/utils\/durationFormat'/)
  })
})
