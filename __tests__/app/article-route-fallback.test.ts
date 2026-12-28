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

it.each([['web', '.web.tsx'], ['ios', '.native.tsx'], ['android', '.native.tsx']])(
  'resolves %s fallback and direct route to the same non-route screen, without cross-route imports',
  (platform, extension) => {
    expect(fs.readFileSync(appRoute, 'utf8')).toContain("export { default } from '@/components/article/ArticleRouteFallback'")
    const adapter = resolveFor(appRoute, fallback, platform).filePath
    expect(adapter).toBe(fs.realpathSync(fallback + extension))
    const route = appRoute.replace('.tsx', extension)
    const source = fs.readFileSync(route, 'utf8')
    const target = source.match(/export \{ default \} from '@\/(.+)'/)?.[1]
    expect(target).toBe('components/article/ArticleRouteFallback' + extension.replace('.tsx', ''))
    if (!target) throw new Error('Missing platform screen export')
    expect(resolveFor(route, path.join(ROOT, target), platform).filePath).toBe(adapter)
    const screen = fs.readFileSync(adapter, 'utf8')
    expect(screen).not.toContain('@/app/')
    expect(screen).not.toMatch(/export.*(?:loader|generateMetadata)/)
    if (platform === 'web') {
      expect(source).toContain('export async function loader')
      expect(source).toContain('export async function generateMetadata')
    } else {
      expect(source).not.toMatch(/export.*(?:loader|generateMetadata)/)
    }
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
