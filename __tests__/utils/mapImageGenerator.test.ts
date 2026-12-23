import fs from 'fs'
import path from 'path'
import { generateStaticMapUrl } from '@/utils/mapImageGenerator'

const ROOT = path.resolve(__dirname, '../..')
const SOURCE_DIRS = ['components', 'services', 'utils', 'workers', 'hooks', 'app']
const SOURCE_FILE = /\.(?:ts|tsx|js|jsx)$/
const SKIP_DIRS = new Set(['node_modules', '.git', 'dist', 'coverage'])

function sourceFiles(dir: string, acc: string[] = []): string[] {
  if (!fs.existsSync(dir)) return acc
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP_DIRS.has(entry.name)) continue
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) sourceFiles(full, acc)
    else if (SOURCE_FILE.test(entry.name) && !/\.(?:test|spec)\./.test(entry.name)) acc.push(full)
  }
  return acc
}

describe('generateStaticMapUrl', () => {
  const points = [
    { name: 'Moscow', lat: 55.75, lng: 37.61 },
    { name: 'SPB', lat: 59.93, lng: 30.31 },
  ]

  it('returns empty string when no points provided', () => {
    expect(generateStaticMapUrl([], {})).toBe('')
  })

  it('returns empty string without API key (dead OSM fallback removed)', () => {
    const url = generateStaticMapUrl(points, { width: 400, height: 300, zoom: 10 })
    expect(url).toBe('')
  })

  it('generates Google Maps URL when apiKey is provided', () => {
    const url = generateStaticMapUrl(points, { zoom: 8, apiKey: 'test-key' })
    expect(url).toContain('maps.googleapis.com')
    expect(url).toContain('test-key')
    expect(url).toContain('55.75')
  })
})

describe('leaflet snapshot fallback removed (#5423)', () => {
  it('drops html2canvas and does not call a second map rasterizer', () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')) as {
      dependencies?: Record<string, string>
      devDependencies?: Record<string, string>
    }
    expect(pkg.dependencies?.html2canvas).toBeUndefined()
    expect(pkg.devDependencies?.html2canvas).toBeUndefined()
    expect(fs.readFileSync(path.join(ROOT, 'yarn.lock'), 'utf8')).not.toContain('html2canvas@')

    const forbidden = /html2canvas|generateLeafletRouteSnapshot|leafletRasterCompositor|captureOwnedLeafletRaster|buildPrintableLeafletMapDataUrl/
    const offenders = SOURCE_DIRS.flatMap((dir) => sourceFiles(path.join(ROOT, dir)))
      .filter((file) => forbidden.test(fs.readFileSync(file, 'utf8')))
      .map((file) => path.relative(ROOT, file))
    expect(offenders).toEqual([])
  })
})
