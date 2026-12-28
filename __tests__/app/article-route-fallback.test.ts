import fs from 'node:fs'
import path from 'node:path'

const ROOT = path.resolve(__dirname, '../..')
const appRoute = path.join(ROOT, 'app/(tabs)/article/[id].tsx')
const fallback = path.join(ROOT, 'components/article/ArticleRouteFallback')
const { resolve } = require('metro-resolver')

// Exercise the actual installed Metro resolver on real project files. Expo's
// tsconfig alias already maps @/ to this absolute project path; no bundler
// configuration or resolver policy is changed.
const resolveFor = (origin: string, target: string, platform: string | null) => resolve({
  originModulePath: origin,
  sourceExts: ['js', 'jsx', 'json', 'ts', 'tsx'],
  assetExts: new Set(),
  preferNativePlatform: platform !== null,
  fileSystemLookup: (file: string) => {
    try {
      const stat = fs.statSync(file)
      return { exists: true, type: stat.isDirectory() ? 'd' : 'f', realPath: fs.realpathSync(file) }
    } catch { return { exists: false } }
  },
  getPackageForModule: () => null,
}, target, platform)

it.each([['web', '.web.ts', '.web.tsx'], ['ios', '.native.ts', '.native.tsx'], ['android', '.native.ts', '.native.tsx']])(
  'resolves %s fallback to the actual exact route screen, not the generic UI or opposite platform',
  (platform, adapterExtension, routeExtension) => {
    expect(fs.readFileSync(appRoute, 'utf8')).toContain("export { default } from '@/components/article/ArticleRouteFallback'")
    const adapter = resolveFor(appRoute, fallback, platform).filePath
    expect(adapter).toBe(fs.realpathSync(fallback + adapterExtension))
    const source = fs.readFileSync(adapter, 'utf8')
    const target = source.match(/export \{ default \} from '@\/(.+)'/)?.[1]
    expect(target).toBe('app/(tabs)/article/[id]' + routeExtension.replace('.tsx', ''))
    if (!target) throw new Error('Missing platform screen export')
    expect(resolveFor(adapter, path.join(ROOT, target), platform).filePath).toBe(fs.realpathSync(appRoute.replace('.tsx', routeExtension)))
    expect(source).not.toMatch(/export.*(?:loader|generateMetadata)/)
    expect(fs.readFileSync(appRoute.replace('.tsx', routeExtension), 'utf8')).not.toContain('ArticleRouteFallback')
  },
)
it('retains the functional generic article screen where there is no platform resolver', () => {
  const resolved = resolveFor(appRoute, fallback, null)
  expect(resolved.filePath).toBe(fs.realpathSync(fallback + '.tsx'))
  const source = fs.readFileSync(resolved.filePath, 'utf8')
  expect(source).toContain('fetchArticleBySlug')
  expect(source).toContain('<ArticleRatingSection')
  expect(source).toContain('<OfflineSaveControl')
})
