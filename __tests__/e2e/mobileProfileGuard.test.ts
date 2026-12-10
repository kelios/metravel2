import fs from 'node:fs'
import path from 'node:path'

import { mobileProfile, viewportProfile } from '@/e2e/helpers/mobileProfile'

// Как в остальных jest-тестах e2e-хелперов: настоящий `@playwright/test` в jest не грузим.
jest.mock('@playwright/test', () => ({ devices: { 'Pixel 7': { userAgent: 'unit-pixel-7' } } }))

// #2928: мобильный профиль e2e собирается только через `mobileProfile` —
// профиль с одним `viewport` наследует десктопный `screen` 1920×1080.
const E2E_ROOT = path.resolve(__dirname, '../../e2e')
const HELPER = 'helpers/mobileProfile.ts'
// Здесь `isMobile` — флаг ветки сценария внутри одного контекста
// (`setViewportSize`), а не эмуляция устройства.
const BRANCH_FLAG_FILES = new Set(['helpers/travelHeroFavorite.ts', 'helpers/travelStickyActionsViewport.ts'])
// Модуль грузит и обычный node (e2e/prod-probe), TS-хелпер ему недоступен:
// профиль собран на месте, но `screen` обязан быть задан явно.
const PLAIN_NODE_FILES = new Set(['helpers/editorFixtureBrowser.js'])

const listSources = (dir: string): string[] =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) return entry.name === 'node_modules' ? [] : listSources(full)
    return /\.(ts|tsx|js|mjs|cjs)$/.test(entry.name) ? [full] : []
  })

// Контексты с голым `viewport`, существовавшие до правила (#3846). Каждый —
// отдельная причина; перевод на профиль меняет UA, `screen` и касания, поэтому
// идёт своей карточкой с прогоном спеки, а не попутно.
const RAW_VIEWPORT_CONTEXT_EXCEPTIONS = new Map<string, string>([
  ['cls-audit.spec.ts', 'замер CLS 390: базовая линия снята на этом контексте, смена профиля меняет цифры'],
  ['helpers/travelMobileCls.ts', 'замер CLS 390: базовая линия снята на этом контексте'],
  ['helpers/travelFastScrollCls.ts', 'замер CLS при быстрой прокрутке: базовая линия снята на этом контексте'],
  ['helpers/travelFullScrollCls.ts', 'замер CLS полной прокрутки: базовая линия снята на этом контексте'],
  ['travel-body-island-production-smoke.spec.ts', 'прод-смоук счёта запросов картинок: перевод — отдельной карточкой'],
  ['first-frame-before-hydration.spec.ts', 'сравнение статического и живого первого кадра в одинаковых контекстах'],
  ['news-catalogue-accessibility.spec.ts', 'телефон без профиля (hasTouch): перевод — отдельной карточкой'],
  ['legal-document-navigation.spec.ts', 'телефон без профиля (hasTouch): перевод — отдельной карточкой'],
  ['place-invitation-navigation.spec.ts', 'телефон без профиля (hasTouch): перевод — отдельной карточкой'],
  ['guest-games-session.spec.ts', 'телефон без профиля (hasTouch): перевод — отдельной карточкой'],
  ['travel-map-popup-close.spec.ts', 'телефон с iPhone-UA без isMobile: перевод — отдельной карточкой'],
  ['travel-header-hydration.spec.ts', 'геометрия без JS сверяется с живой страницей десктоп-проекта (setViewportSize): контексты обязаны совпадать'],
  ['prod-probe/prodProbe.js', 'CLI прод-проб на обычном node: размер из флага, профиль телефона — через contextOptions вызывающего'],
])

/** Строки вызовов `newContext({...})`, чьи опции задают `viewport` не через хелпер профиля. */
function rawViewportContexts(source: string): number[] {
  const lines: number[] = []
  for (const match of source.matchAll(/\bnewContext\(\s*\{/g)) {
    const open = (match.index ?? 0) + match[0].length - 1
    let depth = 0
    let end = open
    for (; end < source.length; end += 1) {
      if (source[end] === '{') depth += 1
      else if (source[end] === '}' && --depth === 0) break
    }
    const options = source.slice(open, end + 1)
    if (/\.\.\.\s*(?:viewportProfile|mobileProfile)\(/.test(options)) continue
    // Ключ `viewport` верхнего уровня опций: `viewport:` или сокращённое `viewport,`/`viewport }`.
    if (/[{,]\s*viewport\s*(?::|,|\})/.test(options)) lines.push(source.slice(0, match.index).split('\n').length)
  }
  return lines
}

describe('e2e mobile profile guard', () => {
  it('builds every mobile emulation profile through mobileProfile()', () => {
    const offenders = listSources(E2E_ROOT)
      .map((file) => path.relative(E2E_ROOT, file).split(path.sep).join('/'))
      .filter((rel) => rel !== HELPER && !BRANCH_FLAG_FILES.has(rel) && !PLAIN_NODE_FILES.has(rel))
      // Любое значение, кроме `false`: `true`, `PIXEL_7.isMobile`,
      // `devices['Pixel 7'].isMobile`, `width === 390`.
      .filter((rel) => /\bisMobile\s*:\s*(?!false\b|boolean\b)[^\s,}]/.test(
        fs.readFileSync(path.join(E2E_ROOT, rel), 'utf8'),
      ))
    expect(offenders).toEqual([])
  })

  // #3846: свой контекст (`browser.newContext`) с голым `viewport` — та же дыра
  // в обход `isMobile`: телефонная ширина с десктопным `screen`, без касаний и
  // мобильного UA. Размер передаётся только через `viewportProfile`/`mobileProfile`;
  // прежний контекст остаётся лишь явным исключением с причиной.
  it('sizes every browser.newContext through the profile helpers', () => {
    const offenders = listSources(E2E_ROOT)
      .map((file) => path.relative(E2E_ROOT, file).split(path.sep).join('/'))
      .filter((rel) => rel !== HELPER && !PLAIN_NODE_FILES.has(rel))
      .flatMap((rel) =>
        rawViewportContexts(fs.readFileSync(path.join(E2E_ROOT, rel), 'utf8')).map((line) => `${rel}:${line}`),
      )
      .filter((hit) => !RAW_VIEWPORT_CONTEXT_EXCEPTIONS.has(hit.replace(/:\d+$/, '')))
    expect(offenders).toEqual([])
    // Переведённый файл уходит из списка: исключение без голого контекста — мёртвое.
    const stale = [...RAW_VIEWPORT_CONTEXT_EXCEPTIONS.keys()].filter(
      (rel) => rawViewportContexts(fs.readFileSync(path.join(E2E_ROOT, rel), 'utf8')).length === 0,
    )
    expect(stale).toEqual([])
  })

  it('detects a raw viewport in a context and accepts the profile spread', () => {
    expect(rawViewportContexts('await browser.newContext({ baseURL, viewport, hasTouch: true })')).toEqual([1])
    expect(rawViewportContexts('browser.newContext({\n  viewport: { width: 390, height: 844 },\n})')).toEqual([1])
    expect(rawViewportContexts('browser.newContext({ baseURL, ...viewportProfile({ width, height }, mobile), javaScriptEnabled: false })')).toEqual([])
    expect(rawViewportContexts('browser.newContext({ ...mobileProfile(), baseURL })')).toEqual([])
    expect(rawViewportContexts('browser.newContext({ baseURL })')).toEqual([])
  })

  it('keeps an explicit phone screen in plain-node profiles', () => {
    for (const rel of PLAIN_NODE_FILES) {
      expect(fs.readFileSync(path.join(E2E_ROOT, rel), 'utf8')).toMatch(/\bscreen:\s*viewport\b/)
    }
  })

  it('gives the phone a phone-sized screen, not the inherited desktop one', () => {
    expect(mobileProfile()).toMatchObject({
      viewport: { width: 390, height: 844 },
      screen: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
    })
    const custom = mobileProfile({ viewport: { width: 320, height: 640 } })
    expect(custom.screen).toEqual({ width: 320, height: 640 })
  })

  // Адаптивный цикл ширин (#2928, повтор 09.12.2026): мобильная ширина — полный
  // профиль телефона с исходным размером, десктопная — только свой viewport.
  it('keeps the loop size and gives only the mobile width a phone profile', () => {
    expect(viewportProfile({ width: 390, height: 900 }, true)).toEqual(
      mobileProfile({ viewport: { width: 390, height: 900 } }),
    )
    expect(viewportProfile({ width: 390, height: 900 }, true)).toMatchObject({ screen: { width: 390, height: 900 } })
    expect(viewportProfile({ width: 1440, height: 900 }, false)).toEqual({
      viewport: { width: 1440, height: 900 },
      isMobile: false,
      hasTouch: false,
    })
  })
})
