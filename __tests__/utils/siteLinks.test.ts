import { existsSync, readFileSync, readdirSync } from 'fs'
import path from 'path'

import {
  APP_PARAM_ROUTE_ROOTS,
  APP_ROUTE_ROOTS,
  isAppRoutePath,
  resolveAppRouteForSiteUrl,
  resolveSitePath,
  isSiteArticlePath,
} from '@/utils/siteLinks'

// Экраны сайта с пустым native fallback: ссылки на них остаются в системном браузере.
// `be`/`en`/`pl`/`uk` — корни языковых версий сайта: у приложения нет `/<locale>/…`.
const APP_WEB_ONLY_ROUTE_ROOTS: ReadonlySet<string> = new Set(['be', 'books', 'en', 'pl', 'uk'])

const APP_DIR = path.resolve(__dirname, '../../app')

/**
 * Корневые сегменты экранов expo-router из файловой системы `app/` и `app/(tabs)/`:
 * файлы-экраны (без `_layout`, `+html`, `+native-intent`, catch-all `[...missing]`)
 * и каталоги; каталог без index и без одноимённого файла-экрана — экран только с параметром.
 */
const readRouteRoots = () => {
  const indexRoots = new Set<string>()
  const paramRoots = new Set<string>()
  for (const dir of [APP_DIR, path.join(APP_DIR, '(tabs)')]) {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (entry.isDirectory()) {
        if (entry.name.startsWith('(')) continue
        // Каталог с index внутри или с файлом-экраном рядом (`places.tsx` +
        // `places/help.tsx` = `/places` и `/places/help`, #3095) — экран с index.
        const siblings = readdirSync(dir)
        const hasIndex =
          readdirSync(path.join(dir, entry.name)).some((name) => /^index(\.\w+)?\.tsx?$/.test(name)) ||
          siblings.some((name) => new RegExp(`^${entry.name}(\\.(web|native|ios|android))?\\.tsx?$`).test(name))
        ;(hasIndex ? indexRoots : paramRoots).add(entry.name)
        continue
      }
      if (!/\.tsx?$/.test(entry.name)) continue
      const base = entry.name.replace(/\.tsx?$/, '').replace(/\.(web|native|ios|android)$/, '')
      if (/^[_+[]/.test(base)) continue
      indexRoots.add(base === 'index' ? '' : base)
    }
  }
  return { indexRoots, paramRoots }
}

const ROOT_DIR = path.resolve(__dirname, '../..')

/** Файл модуля `@/…` в варианте, который собирает native-бандл (`.native` важнее общего). */
const resolveNativeModule = (specifier: string): string | null => {
  const base = path.join(ROOT_DIR, specifier.replace(/^@\//, ''))
  for (const candidate of [`${base}.native.tsx`, `${base}.tsx`, `${base}.native.ts`, `${base}.ts`, path.join(base, 'index.tsx')]) {
    if (existsSync(candidate)) return candidate
  }
  return null
}

/** Native-файл экрана корня: `<root>.native.tsx`, `<root>.tsx` или `<root>/index(.native).tsx`. */
const resolveNativeRouteFile = (root: string): string | null => {
  for (const dir of [APP_DIR, path.join(APP_DIR, '(tabs)')]) {
    const name = root || 'index'
    for (const candidate of [
      path.join(dir, `${name}.native.tsx`),
      path.join(dir, `${name}.tsx`),
      path.join(dir, name, 'index.native.tsx'),
      path.join(dir, name, 'index.tsx'),
    ]) {
      if (existsSync(candidate)) return candidate
    }
  }
  return null
}

/**
 * Экран-заглушка на native: default-экспорт маршрута — реэкспорт модуля, который
 * в native-варианте отдаёт `NotFoundScreen` или пустой `return null`. Ссылка на
 * такой корень внутри приложения открыла бы «страница не найдена» (#4264).
 */
const isNativeStubRoot = (root: string): boolean => {
  const routeFile = resolveNativeRouteFile(root)
  if (!routeFile) return false
  const source = readFileSync(routeFile, 'utf8')
  const reexport = /export\s*\{\s*default\s*\}\s*from\s*['"](@\/[^'"]+)['"]/.exec(source)
  const imported = /^import\s+(\w+)\s+from\s*['"](@\/[^'"]+)['"]/m.exec(source)
  const specifier =
    reexport?.[1] ?? (imported && new RegExp(`export\\s+default\\s+${imported[1]}\\b`).test(source) ? imported[2] : null)
  if (!specifier) return false
  const moduleFile = resolveNativeModule(specifier)
  if (!moduleFile) return false
  const screen = readFileSync(moduleFile, 'utf8')
  return (
    /export\s*\{\s*default\s*\}\s*from\s*['"]@\/components\/screens\/NotFoundScreen['"]/.test(screen) ||
    /export\s+default\s+function\s+\w+\s*\([^)]*\)\s*\{\s*return\s+null;?\s*\}/.test(screen)
  )
}

describe('siteLinks', () => {
  it('keeps roots whose native screen is a stub in the web-only list (#4264)', () => {
    const { indexRoots } = readRouteRoots()
    const stubRoots = [...indexRoots].filter(isNativeStubRoot).sort()

    // Контроль детектора на заведомо известных заглушке и полноценном экране.
    expect(stubRoots).toContain('books')
    expect(isNativeStubRoot('quests')).toBe(false)
    for (const root of stubRoots) {
      expect({ root, webOnly: APP_WEB_ONLY_ROUTE_ROOTS.has(root) }).toEqual({ root, webOnly: true })
    }
  })

  it('routes game links to the native catalog or the named activity (#4276)', () => {
    expect(resolveAppRouteForSiteUrl('/games')).toBe('/games')
    expect(resolveAppRouteForSiteUrl('/games/city-deck')).toBe('/games/city-deck')
    expect(resolveAppRouteForSiteUrl('/games?where=car')).toBe('/games?where=car')
    expect(resolveAppRouteForSiteUrl('https://metravel.by/games?quiz=poland')).toBe('/games?quiz=poland')
    expect(isAppRoutePath('/games')).toBe(true)
    expect(resolveAppRouteForSiteUrl('/games/?quiz=poland#top')).toBe('/games?quiz=poland')
    expect(resolveAppRouteForSiteUrl('/games/print/')).toBe('/games/print')
    expect(resolveAppRouteForSiteUrl('/games/quiz-poland/')).toBe('/games/quiz-poland')
    expect(resolveAppRouteForSiteUrl('/games/quiz-poland/extra')).toBeNull()
    expect(resolveAppRouteForSiteUrl('/games//print')).toBeNull()
    expect(resolveAppRouteForSiteUrl('/games/for')).toBeNull()
    expect(resolveAppRouteForSiteUrl('/games/Upper-case')).toBeNull()
  })

  it('keeps the app route allowlist in sync with the expo-router file tree', () => {
    const { indexRoots, paramRoots } = readRouteRoots()

    expect([...APP_ROUTE_ROOTS, ...APP_WEB_ONLY_ROUTE_ROOTS].sort()).toEqual([...indexRoots].sort())
    expect([...APP_PARAM_ROUTE_ROOTS].sort()).toEqual([...paramRoots].sort())
    for (const root of APP_WEB_ONLY_ROUTE_ROOTS) {
      expect(APP_ROUTE_ROOTS.has(root)).toBe(false)
      expect(APP_PARAM_ROUTE_ROOTS.has(root)).toBe(false)
    }
  })

  it('resolves own-site paths for relative and metravel.by URLs only', () => {
    expect(resolveSitePath('/travels/123')).toBe('/travels/123')
    expect(resolveSitePath('https://metravel.by/article/slug?x=1#h')).toBe('/article/slug?x=1#h')
    expect(resolveSitePath('https://www.metravel.by/travels/7')).toBe('/travels/7')
    expect(resolveSitePath('http://METRAVEL.BY/quests/minsk')).toBe('/quests/minsk')
    expect(resolveSitePath('https://metravel.by')).toBe('/')
    expect(resolveSitePath('about:///travels/oriavskii-zamok')).toBe('/travels/oriavskii-zamok')

    expect(resolveSitePath('https://evil-metravel.by/x')).toBeNull()
    expect(resolveSitePath('https://metravel.by.evil.com/x')).toBeNull()
    expect(resolveSitePath('//evil.com/path')).toBeNull()
    expect(resolveSitePath('https://metravel.by//evil.com/path')).toBeNull()
    expect(resolveSitePath('about:////evil.com/path')).toBeNull()
    expect(resolveSitePath('/\\evil.com/path')).toBeNull()
    expect(resolveSitePath('/\t/evil.com/path')).toBeNull()
    expect(resolveSitePath('mailto:a@b.by')).toBeNull()
    expect(resolveSitePath('#section')).toBeNull()
    expect(resolveSitePath(null)).toBeNull()
  })

  it('keeps web-only book links outside native routes while preserving the cookie fallback', () => {
    for (const href of ['/books', '/books/belarus?profile=album-a5#download', 'https://metravel.by/books/belarus']) {
      expect(resolveAppRouteForSiteUrl(href)).toBeNull()
    }
    expect(isAppRoutePath('/books')).toBe(false)
    expect(isAppRoutePath('/books/belarus')).toBe(false)
    expect(resolveAppRouteForSiteUrl('/cookies')).toBe('/cookies')
  })

  it('treats only paths with an app screen as app routes', () => {
    expect(isAppRoutePath('/')).toBe(true)
    expect(isAppRoutePath('/places?country=BY')).toBe(true)
    expect(isAppRoutePath('/quests/minsk/old-town')).toBe(true)
    expect(isAppRoutePath('/travels/forty-krakova')).toBe(true)
    expect(isAppRoutePath('/user/42')).toBe(true)
    expect(isAppRoutePath('/book-exports/1b2f8c70-3c9e-4a65-8f44-6f8a8e1c0d11')).toBe(true)

    expect(isAppRoutePath('/travels')).toBe(false)
    expect(isAppRoutePath('/book-exports')).toBe(false)
    expect(isAppRoutePath('/board')).toBe(false)
    expect(isAppRoutePath('/api/travels/1/')).toBe(false)
    expect(isAppRoutePath('/media/x.jpg')).toBe(false)
    expect(isAppRoutePath('/achievements/901')).toBe(false)
  })

  it('returns the app route without the hash (NATIVE_COMPAT_RULES §9)', () => {
    expect(resolveAppRouteForSiteUrl('https://metravel.by/travels/slug?returnTo=%2Fsearch#points')).toBe(
      '/travels/slug?returnTo=%2Fsearch',
    )
    expect(resolveAppRouteForSiteUrl('https://metravel.by/#top')).toBe('/')
    expect(resolveAppRouteForSiteUrl('https://metravel.by/become-author#benefits')).toBe('/become-author')
    expect(resolveAppRouteForSiteUrl('https://metravel.by/book-exports/1b2f8c70-3c9e-4a65-8f44-6f8a8e1c0d11#download')).toBe(
      '/book-exports/1b2f8c70-3c9e-4a65-8f44-6f8a8e1c0d11',
    )
    expect(resolveAppRouteForSiteUrl('https://metravel.by/board')).toBeNull()
    expect(resolveAppRouteForSiteUrl('https://example.com/travels/slug')).toBeNull()
  })
})

describe('isSiteArticlePath (#2144)', () => {
  it.each(['/travel/1', '/travels/slug?x=1', '/article/post', '/articles/post#h'])('%s — статья', (path) => {
    expect(isSiteArticlePath(path)).toBe(true)
  })

  it.each(['/travels', '/travels/', '/quests/minsk', '/media/x.jpg', '/', ''])('%s — не статья', (path) => {
    expect(isSiteArticlePath(path)).toBe(false)
  })
})
