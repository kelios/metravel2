import { Platform, StyleSheet } from 'react-native'

import { getThemedColors } from '@/constants/designSystem'
import { createStyles } from '@/screens/tabs/PlacesScreen.styles'
import { WEB_DESKTOP_FOOTER_LAYOUT, WEB_MOBILE_DOCK_LAYOUT } from '@/components/layout/webMobileDockLayout'
import { buildCriticalCSS } from '@/utils/criticalCSSBuilder'
import { contributionContainerStyle, CONTRIBUTION_BANNER_LAYOUTS, CONTRIBUTION_CONTAINER_LAYOUTS } from '@/components/common/contributionBannerLayout'
import { buildBreakpointLayoutCss } from '@/utils/breakpointLayout'

describe('contribution banner CSS-first geometry (#3386)', () => {
  it('emits both densities and every container tier from their runtime registries in ascending order', () => {
    const css = buildCriticalCSS()
    for (const layout of Object.values(CONTRIBUTION_BANNER_LAYOUTS)) {
      expect(css).toContain(buildBreakpointLayoutCss(layout))
      // Ряд кнопок рисует ButtonGroup: от ширины вьюпорта он не зависит, правила в critical CSS нет.
      expect(css).not.toContain(`[data-bp-layout="${layout.scope}-action"]`)
    }
    const positions = CONTRIBUTION_CONTAINER_LAYOUTS.map(layout => css.indexOf(buildBreakpointLayoutCss(layout)))
    expect(positions.every(position => position >= 0)).toBe(true)
    expect(positions).toEqual([...positions].sort((left, right) => left - right))
  })

  it.each([
    [0, 8, 4, 1280], [359, 8, 4, 1280], [360, 16, 8, 1280],
    [767, 16, 8, 1280], [768, 32, 24, 1280], [1023, 32, 24, 1280],
    [1024, 40, 32, 1280], [1919, 40, 32, 1280], [1920, 40, 32, 1536],
  ])('preserves the existing container geometry at width %i', (width, horizontal, vertical, maxWidth) => {
    expect(contributionContainerStyle(width)).toEqual({
      paddingLeft: horizontal, paddingRight: horizontal, paddingTop: vertical, paddingBottom: vertical, maxWidth,
    })
  })
})

it('reserves the quest filter panel in the static frame at the shared boundaries', () => {
  const css = buildCriticalCSS()
  const regular = css.match(/@media \(min-width:1024px\)\{\n\s*\[data-bp-layout="quest-filter-frame-root"\][^}]+}\n[^}]+}/)?.[0]
  const wide = css.match(/@media \(min-width:1280px\)\{\n\s*\[data-bp-layout="quest-filter-frame-root"\][^}]+}\n[^}]+}/)?.[0]
  expect(regular).toContain('flex-direction:row !important;gap:16px !important')
  expect(regular).toContain('flex-basis:280px !important;width:280px !important')
  expect(wide).toContain('gap:24px !important')
  expect(wide).toContain('flex-basis:320px !important;width:320px !important')
})

// #2705: native lazy loading controls fetching, not whether an already loaded
// photo may paint with its visible card. Global render skipping delayed only
// the photo while its text/buttons were already on screen.
describe('buildCriticalCSS: lazy photos paint with their visible content', () => {
  it('never skips image rendering or invents a lazy-only intrinsic height', () => {
    const imageRules = buildCriticalCSS()
      .split('\n')
      .filter(line => /(?:^|[\s,])img(?:\[|[\s,{])/.test(line))

    expect(imageRules.length).toBeGreaterThan(0)
    expect(imageRules.join('\n')).not.toMatch(/content-visibility\s*:\s*(?:auto|hidden)/)
    expect(imageRules.join('\n')).not.toMatch(/contain-intrinsic-size/)
  })
})

// Регресс #1: широкое правило `[data-testid="travel-details-hero"] img{max-width:720px}`
// ловило каждый слой галереи. Резкий слой и blur-подложка обходят его инлайновым
// `max-width:none`, а blurhash-слой рисует expo-image — своих стилей у него нет,
// поэтому на desktop (контейнер 990-1400px) он зажимался в 720px, прижимался к левому
// краю и вместо кадра оставлял пустую полосу справа.
describe('buildCriticalCSS: правила hero не зажимают слои галереи', () => {
  const css = buildCriticalCSS()
  const heroImgRules = css
    .split('\n')
    .filter((line) => line.includes('[data-testid="travel-details-hero"]') && line.includes('img'))

  it('ограничивает ширину только LCP-картинке, а не всем img внутри hero', () => {
    expect(heroImgRules).not.toHaveLength(0)

    for (const rule of heroImgRules) {
      const selector = rule.slice(0, rule.indexOf('{'))
      // Селектор обязан быть прицельным: либо LCP-картинка, либо не про ширину вовсе.
      if (/max-width/.test(rule)) {
        expect(selector).toContain('img[data-lcp]')
      }
    }
  })

  it('не задаёт hero-картинкам max-width уже́ контейнера', () => {
    for (const rule of heroImgRules) {
      const maxWidth = rule.match(/max-width:\s*([^;}]+)/)?.[1]?.trim()
      if (!maxWidth) continue
      // `720px` и любой другой фиксированный потолок обрезает слой на широком экране.
      expect(maxWidth).not.toMatch(/^\d+px$/)
    }
  })

  it('возвращает blurhash-слою полную ширину контейнера', () => {
    expect(css).toContain(
      '[data-hero-data-placeholder="true"] img{width:100%;height:100%;max-width:none;aspect-ratio:auto;object-fit:cover}',
    )
  })
})

// #1298: шапка есть в статическом HTML, поэтому её первый кадр рисует браузер, а
// не React. `CustomHeader` отдаёт до гидратации desktop-геометрию строки, и
// единственное, что приводит её к мобильному виду раньше единого кадра React, —
// этот блок. Если он потеряется или разъедется с хуками `dataSet`, вернётся
// сдвиг логотипа 44x44 -> 115x44 и переключателя языка 624 -> 1167.
describe('buildCriticalCSS: до-гидрационная раскладка шапки', () => {
  const css = buildCriticalCSS()
  const block = css.slice(css.indexOf('@media (max-width:1279.98px){'))
  const mediaBlock = block.slice(0, block.indexOf('\n}') + 2)

  it('содержит media-блок мобильной шапки', () => {
    expect(css).toContain('@media (max-width:1279.98px){')
  })

  it('фиксирует desktop-высоту строки до регистрации атомарных стилей RNW', () => {
    expect(css).toContain('[data-header-inner="true"]{height:64px !important}')
  })

  it.each([
    ['[data-header-logo-wordmark="true"]', 'display:none'],
    ['[data-header-logo-image="true"]', 'width:26px'],
    ['[data-header-slot="nav"]', 'display:none'],
    ['[data-header-slot="account"]', 'flex:1 1 0%'],
    ['[data-header-lang-chevron="true"]', 'display:none'],
    ['[data-testid="header-language-switcher"]', 'min-width:54px'],
    ['[data-header-inner="true"]', 'height:56px'],
    ['[data-header-inner="true"]', 'padding:6px'],
    ['[data-testid="main-header"]', 'padding-bottom:6px'],
  ])('приводит %s к мобильной ветке (%s)', (selector, declaration) => {
    const rule = mediaBlock.split('\n').find((line) => line.trim().startsWith(selector))
    expect(rule).toBeDefined()
    expect(rule).toContain(declaration)
  })

  it('помечает каждое правило !important — иначе его перебьют атомарные классы RNW', () => {
    const rules = mediaBlock
      .split('\n')
      .map((line) => line.trim())
      // Header-slot height intentionally stays non-important: after the first
      // real onLayout measurement, React's inline height must be able to win.
      .filter(
        (line) =>
          line.startsWith('[') &&
          line.includes('{') &&
          !line.startsWith('[data-header-slot=""]'),
      )

    expect(rules).not.toHaveLength(0)
    for (const rule of rules) {
      expect(rule).toContain('!important')
    }
  })
})

// #1563: travel detail reserves a 52px mobile context row in the static React
// snapshot. At 768–1279 the runtime HeaderContextBar uses desktop breadcrumbs
// (44px controls + two borders = 46px); at >=1280 that route renders no context
// row. The route-specific marker lets critical CSS make the static reservation
// equal the first runtime frame without changing home/quest context bars.
describe('buildCriticalCSS: travel context fallback matches runtime geometry', () => {
  const css = buildCriticalCSS()

  const mediaBlock = (query: string) => {
    const tail = css.slice(css.indexOf(query))
    return tail.slice(0, tail.indexOf('\n}') + 2)
  }

  it('owns the 52px mobile reservation in critical CSS', () => {
    expect(css).toContain(
      '[data-header-context-fallback="travel"]{height:52px !important;min-height:52px !important}',
    )
  })

  it('uses the measured 46px desktop breadcrumb box at 768–1279', () => {
    const query = '@media (min-width:768px) and (max-width:1279.98px){'
    const block = mediaBlock(query)

    expect(css).toContain(query)
    expect(block).toContain(
      '[data-header-context-fallback="travel"]{height:46px !important;min-height:46px !important}',
    )
  })

  it('removes the travel-only fallback where runtime renders no context row', () => {
    const query = '@media (min-width:1280px){'
    const block = mediaBlock(query)

    expect(css).toContain(query)
    expect(block).toContain(
      '[data-header-context-fallback="travel"]{display:none !important;height:0 !important;min-height:0 !important}',
    )
  })

  it('keeps all three viewport corrections route-specific', () => {
    const markerRules = css
      .split('\n')
      .filter((line) => line.includes('[data-header-context-fallback="travel"]'))

    expect(markerRules).toHaveLength(3)
    for (const rule of markerRules) {
      expect(rule).toContain('[data-header-context-fallback="travel"]')
      expect(rule).not.toContain('html.travel-route')
      expect(rule).toContain('!important')
    }
  })
})

describe('buildCriticalCSS: default context fallback matches responsive geometry', () => {
  const css = buildCriticalCSS()

  it('uses 52px below tablet and 46px from tablet upward', () => {
    expect(css).toContain(
      '[data-header-context-fallback="default"]{height:52px !important;min-height:52px !important}',
    )
    expect(css).toContain(
      '@media (min-width:768px){\n  [data-header-context-fallback="default"]{height:46px !important;min-height:46px !important}',
    )
  })
})

describe('buildCriticalCSS: quest detail compact row matches first-frame ownership', () => {
  const css = buildCriticalCSS()
  it('suppresses branding through tablet widths and retains the 52px row fallback', () => {
    const tail = css.slice(css.indexOf('@media (max-width:1279.98px){'))
    const compact = tail.slice(0, tail.indexOf('\n}') + 2)
    expect(compact).toContain('[data-header-brand="quest-compact-hidden"]{padding-bottom:0 !important;min-height:0 !important}')
    expect(compact).toContain('[data-header-brand="quest-compact-hidden"] [data-header-inner="true"]{display:none !important}')
    expect(css).toContain('[data-header-context-fallback="quest"]{height:52px !important;min-height:52px !important}')
  })
  it('does not add a second quest row above the wide desktop sidebar', () => {
    const tail = css.slice(css.indexOf('@media (min-width:1280px){'))
    const wide = tail.slice(0, tail.indexOf('\n}') + 2)
    expect(wide).toContain('[data-header-context-fallback="quest"]{display:none !important;height:0 !important;min-height:0 !important}')
  })
})

// #1334: `/places` до гидратации не знает ширину и рисует обе шапки каталога.
// Выбор между ними делает только этот блок; без него компактная панель
// появлялась после гидратации и опускала каталог на 115 px (CLS 0,537).
describe('buildCriticalCSS: до-гидрационная раскладка /places', () => {
  const css = buildCriticalCSS()
  const mobileBlockStart = css.indexOf('@media (width < 1024px){')
  const mobileBlockTail = css.slice(mobileBlockStart)
  const mobileBlock = mobileBlockTail.slice(0, mobileBlockTail.indexOf('@media (760px <= width < 1100px){'))

  it.each([
    ['@media (width < 1024px){', '[data-testid="places-topbar"]{display:none !important}'],
    ['@media (min-width:1024px){', '[data-testid="places-compact-bar"]{display:none !important}'],
  ])('в %s прячет вторую шапку (%s)', (media, rule) => {
    const block = css.slice(css.indexOf(media))
    const mediaBlock = block.slice(0, block.indexOf('\n}') + 2)

    expect(css).toContain(media)
    expect(mediaBlock).toContain(rule)
  })

  // Порог обязан совпадать с общим порогом панели в PlacesScreen: разъезд
  // вернёт кадр, где видны обе шапки или ни одной.
  it('держит порог 1024 px в обеих ветках', () => {
    expect(css).toContain('@media (width < 1024px){')
    expect(css).toContain('@media (min-width:1024px){')
  })

  it.each([
    ['[data-testid="places-layout"][data-places-prehydration="true"]', 'min-height:calc(100vh - 179px)'],
    ['[data-places-prehydration="true"] [data-testid="places-sidebar"]', 'display:none'],
    ['[data-places-prehydration="true"] [data-testid="places-main"]', 'padding:12px 24px 32px'],
    ['[data-places-prehydration="true"] [data-testid="places-results-title"]', 'font-size:17px'],
    ['[data-places-prehydration="true"] [data-testid="places-sort-select"]', 'min-height:44px'],
    ['[data-places-prehydration="true"] [data-testid="places-cards-grid"]', 'flex-direction:column'],
    ['[data-places-prehydration="true"] [data-testid^="places-skeleton-card-"]', 'flex-basis:auto'],
  ])('фиксирует mobile first-paint геометрию %s (%s)', (selector, declaration) => {
    const rule = mobileBlock
      .split('\n')
      .find((line) => line.trim().startsWith(selector))

    expect(rule).toBeDefined()
    expect(rule).toContain(declaration)
    expect(rule).toContain('!important')
  })

  it('не оставляет sidebar скрытым после гидратации', () => {
    expect(mobileBlock).not.toContain('\n  [data-testid="places-sidebar"]{display:none')
    expect(mobileBlock).toContain(
      '[data-places-prehydration="true"] [data-testid="places-sidebar"]{display:none !important}',
    )
  })

  it('keeps the desktop clear action out of compact URL-application frames', () => {
    expect(mobileBlock).toContain('[data-testid="places-desktop-clear-categories"]{display:none !important}')
    expect(mobileBlock).toContain('[data-testid="places-desktop-clear-reserve"]{display:none !important}')
  })

  it('reserves the clear action on desktop without showing it before URL intent is applied', () => {
    const beforeCompactRules = css.slice(0, mobileBlockStart)
    expect(beforeCompactRules).toContain('[data-testid="places-desktop-clear-reserve"]{visibility:hidden!important}')
    expect(beforeCompactRules).not.toContain('[data-testid="places-desktop-clear-reserve"]{display:none')
  })
})

// #1334 (регресс-контроль). Правила выше — это ручная копия мобильной ветки
// `PlacesScreen.styles`. Пока значения совпадают, первый кадр статического HTML
// и кадр после гидратации имеют одну геометрию, и CLS `/places` держится на
// 0,0025 (замер прода 2026-08-10, 5/5 прогонов, mobile 412x823, CPU 4x).
// Разъезд любого числа возвращает исходный дефект: каталог 412x628 -> 412x444 и
// CLS 0,519. Ассерты ниже сравнивают CSS не с литералом, а с реальным стилем —
// иначе правка `PlacesScreen.styles` проходит CI молча.
describe('buildCriticalCSS: до-гидрационные размеры /places равны мобильным стилям экрана', () => {
  const css = buildCriticalCSS()
  const mobileBlockTail = css.slice(css.indexOf('@media (width < 1024px){'))
  const mobileBlock = mobileBlockTail.slice(0, mobileBlockTail.indexOf('@media (760px <= width < 1100px){'))

  const originalOS = Platform.OS
  beforeAll(() => {
    // `layout.minHeight` живёт под `Platform.OS === 'web'`: на других платформах
    // резервации нет и сравнивать было бы нечего.
    ;(Platform as unknown as { OS: string }).OS = 'web'
  })
  afterAll(() => {
    ;(Platform as unknown as { OS: string }).OS = originalOS
  })

  const compactStyles = () => createStyles(getThemedColors(false), true, false)
  const flat = (style: unknown) => StyleSheet.flatten(style as never) as Record<string, unknown>
  /** `margin-top:0` и `0px` — одно и то же значение, сравнивать их как строки нельзя. */
  const px = (value: unknown) => (Number(value) === 0 ? '0' : `${value}px`)
  const asPx = (declared: string) => (Number.parseFloat(declared) === 0 ? '0' : declared)

  /** Разбирает объявления одного правила критического CSS в карту свойств. */
  const declarationsOf = (selector: string): Record<string, string> => {
    const line = mobileBlock.split('\n').find((entry) => entry.trim().startsWith(selector))
    if (!line) throw new Error(`критический CSS потерял правило «${selector}»`)
    const body = line.slice(line.indexOf('{') + 1, line.lastIndexOf('}'))
    return Object.fromEntries(
      body
        .split(';')
        .filter(Boolean)
        .map((declaration) => {
          const colon = declaration.indexOf(':')
          return [
            declaration.slice(0, colon).trim(),
            declaration.slice(colon + 1).replace('!important', '').trim(),
          ]
        }),
    ) as Record<string, string>
  }

  it('резервирует ту же высоту каталога, что и мобильная ветка стилей', () => {
    const declared = declarationsOf('[data-testid="places-layout"][data-places-prehydration="true"]')
    const layout = flat(compactStyles().layout)

    expect(declared['min-height']).toBe(layout.minHeight)
    expect(declared['flex-direction']).toBe(layout.flexDirection)
    expect(asPx(declared['margin-top'])).toBe(px(layout.marginTop))
  })

  it('повторяет отступы и шаг колонки результатов', () => {
    const declared = declarationsOf('[data-places-prehydration="true"] [data-testid="places-main"]')
    const main = flat(compactStyles().main)

    expect(declared.padding).toBe(
      `${main.paddingTop}px ${main.paddingHorizontal}px ${main.paddingBottom}px`,
    )
    expect(declared.gap).toBe(`${main.gap}px`)
  })

  it('повторяет типографику заголовка результатов', () => {
    const declared = declarationsOf(
      '[data-places-prehydration="true"] [data-testid="places-results-title"]',
    )
    const title = flat(compactStyles().resultsTitle)

    expect(declared['font-size']).toBe(`${title.fontSize}px`)
    expect(declared['line-height']).toBe(`${title.lineHeight}px`)
    expect(declared['letter-spacing']).toBe(`${title.letterSpacing}px`)
    expect(declared['font-weight']).toBe(String(title.fontWeight))
    expect(declared['min-height']).toBe(`${title.minHeight}px`)
    expect(title.minHeight).toBe(Number(title.lineHeight) * 2)
  })

  // #4304: запас на две строки широкого заголовка выше телефонного блока на 16 px.
  it('снимает с блока заголовка запас, которого нет у узкой раскладки', () => {
    const declared = declarationsOf(
      '[data-places-prehydration="true"] [data-testid="places-results-heading"]',
    )

    expect(declared['min-height']).toBe('0')
    expect(flat(compactStyles().resultsTitleBlock).minHeight).toBeUndefined()
  })

  it('повторяет размер контрола сортировки', () => {
    const declared = declarationsOf(
      '[data-places-prehydration="true"] [data-testid="places-sort-select"]',
    )
    const sortSelect = flat(compactStyles().sortSelect)

    expect(declared['min-height']).toBe(`${sortSelect.minHeight}px`)
    expect(declared['padding-left']).toBe(`${sortSelect.paddingHorizontal}px`)
    expect(declared['padding-right']).toBe(`${sortSelect.paddingHorizontal}px`)
  })

  it('повторяет раскладку сетки карточек и ширину слота', () => {
    const grid = declarationsOf('[data-places-prehydration="true"] [data-testid="places-cards-grid"]')
    const gridStyle = flat(compactStyles().cardsGrid)

    expect(grid['flex-direction']).toBe(gridStyle.flexDirection)
    expect(grid['flex-wrap']).toBe(gridStyle.flexWrap)
    expect(grid.gap).toBe(`${gridStyle.gap}px`)

    const slot = declarationsOf(
      '[data-places-prehydration="true"] [data-testid^="places-skeleton-card-"]',
    )
    const card = flat(compactStyles().card)

    expect(slot.width).toBe(card.width)
    expect(slot['flex-grow']).toBe(String(card.flexGrow))
    expect(slot['flex-shrink']).toBe(String(card.flexShrink))
    expect(slot['flex-basis']).toBe(card.flexBasis)
  })
})

// #1479: `content-visibility:auto` на блоке ПЕРВОГО экрана travel-detail —
// единственный источник CLS на странице статьи. Пропускать рендер там нечего
// (mobile 412x823: блок на y=675, то есть в стартовом вьюпорте), а вот
// перещёлкивание между `contain-intrinsic-size` и реальной высотой двигает всё
// нижележащее. Замер на живом проде: с правилом CLS 0.01110 и два сдвига по
// 0.005551 в 3/3 итерациях, без правила — 0.00000 и ноль сдвигов в 3/3.
describe('buildCriticalCSS: первый экран travel-detail не пропускает рендер', () => {
  const css = buildCriticalCSS()

  const declarationsFor = (selector: string) =>
    css
      .split('\n')
      .filter((line) => line.trim().startsWith(`${selector}{`))
      .join(' ')

  // #3430: `author` — карточка автора в desktop-сайдбаре первого экрана.
  it.each(['quick-facts', 'author', 'description'])('не вешает content-visibility на %s', (section) => {
    const rule = declarationsFor(`[data-testid="travel-details-${section}"]`)

    expect(rule).not.toMatch(/content-visibility/)
    expect(rule).not.toMatch(/contain-intrinsic-size/)
  })

  it('оставляет content-visibility только заведомо нижним секциям', () => {
    const skipped = css
      .split('\n')
      .filter((line) => line.includes('content-visibility:auto'))
      .map((line) => line.slice(0, line.indexOf('{')))

    // Регрессия ловится по составу списка: любой новый первый экран travel
    // должен попасть сюда осознанно, а не приехать вместе с чужой правкой.
    expect(skipped).toEqual(
      expect.arrayContaining([
        '[data-testid="travel-details-author-mobile"]',
        '[data-testid="travel-offline-reader"] [data-testid="travel-details-description"]',
      ]),
    )
    expect(skipped).not.toContain('[data-testid="travel-details-quick-facts"]')
    expect(skipped).not.toContain('[data-testid="travel-details-author"]')
    // #4435: a full server-rendered description must reserve its actual flow,
    // never a CSS intrinsic estimate before the reader reaches it.
    expect(skipped).not.toContain('[data-testid="travel-details-description"]')
  })

  it.each(['map', 'points'])('leaves the mounted %s geometry to its deferred section instead of a duplicated critical guess', section => {
    const rule = declarationsFor(`[data-testid="travel-details-${section}"]`)
    expect(rule).not.toMatch(/content-visibility/)
    expect(rule).not.toMatch(/contain-intrinsic-size/)
  })
})

describe('buildCriticalCSS: шрифт иконок (#2170)', () => {
  it('does not register the obsolete 3/6-column advent tile grid', () => {
    expect(buildCriticalCSS()).not.toContain('[data-bp-layout="advent-grid-tile"]')
  })

  it('emits the /advent dock column for the wide first frame', () => {
    const css = buildCriticalCSS()
    expect(css).toContain('[data-bp-layout="advent-screen-body"]{flex-direction:row !important}')
    expect(css).toContain('[data-bp-layout="advent-screen-dock"]{display:flex !important}')
    expect(css).toContain('[data-bp-layout="advent-screen-dockBar"]{display:none !important}')
  })

  it('widens the /games hub by the filter column from the first wide frame', () => {
    // Heading lives in static HTML: hydration must not move it when filters become a side column.
    expect(buildCriticalCSS()).toMatch(/@media \(min-width:1024px\)\{\n\s*\[data-bp-layout="games-catalog-container"\]\{max-width:1504px !important\}/)
  })

  it('прячет иконку до загрузки её шрифта — иначе запасной шрифт рисует код иконки «квадратом»', () => {
    const { getIconFontGuardCss } = require('@/utils/iconFontShell')
    const css = require('@/utils/criticalCSSBuilder').buildCriticalCSS()
    expect(css).toContain(getIconFontGuardCss())
    expect(css).toContain('html:not(.icon-font-ready) [data-icon-font]{visibility:hidden;font-size:0!important}')
  })

  it('не объявляет @font-face: гарнитуру регистрирует скрипт после LCP-картинки', () => {
    const css = require('@/utils/criticalCSSBuilder').buildCriticalCSS()
    expect(css).not.toContain('@font-face')
  })
})


// #2216: CSS must hide the eager markup at the actual Footer1280 boundary before JS.
describe('eager mobile dock critical geometry', () => {
  const css = buildCriticalCSS()
  it('registers dock visibility at1280 and keeps the compact label/side-padding contract', () => {
    expect(css).toMatch(/@media \(min-width:1280px\)\{\s*\[data-bp-layout="web-mobile-dock-shell"\]\{display:none !important\}/u)
    expect(WEB_MOBILE_DOCK_LAYOUT.blocks.shell.narrow).toEqual({ display: 'flex' })
    expect(css).toContain('@media (min-width:391px)')
    expect(css).toContain('padding-left:4px !important;padding-right:4px !important')
  })
  it('selects the intrinsic desktop footer at the same SSR breakpoint as the dock', () => {
    expect(WEB_DESKTOP_FOOTER_LAYOUT.minWidth).toBe(WEB_MOBILE_DOCK_LAYOUT.minWidth)
    expect(WEB_DESKTOP_FOOTER_LAYOUT.blocks.shell.narrow).toEqual({ display: 'none' })
    expect(WEB_DESKTOP_FOOTER_LAYOUT.blocks.shell.wide).toEqual({ display: 'flex' })
    expect(css).toContain('[data-bp-layout="web-desktop-footer-shell"]{display:flex !important}')
  })
  it('keeps hidden phone brand rows hidden and fallback burger conditional on actual loaded control', () => {
    expect(css).toContain('[data-header-brand="phone-hidden"] [data-header-inner="true"]{display:none !important}')
    expect(css).toContain('[data-header-slot="account"]:has([data-testid="mobile-menu-open"]) [data-testid="header-more-fallback"]{display:none !important}')
  })
})

// Shared #2330 marker owner is app/(tabs)/_layout.tsx (MAP author); no generic header hiding.
it('hides only the marked map header slot in the768 mobile media before first paint', () => {
  const css = buildCriticalCSS()
  const start = css.indexOf('@media (max-width:767.98px){')
  const block = css.slice(start, css.indexOf('\n}', start))
  expect(start).toBeGreaterThanOrEqual(0)
  expect(block).toContain('[data-header-slot=""][data-map-header-slot="true"]{display:none !important;height:0 !important;min-height:0 !important}')
  expect(css.match(/\[data-header-slot=""\]\[data-map-header-slot="true"\]/gu)).toHaveLength(1)
})
