import fs from 'fs'
import { createHash } from 'node:crypto'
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

describe('leaflet source fallback removed; dependency cleanup still pending (#5423)', () => {
  it('does not call a second map rasterizer or import html2canvas at runtime', () => {
    const forbidden = /html2canvas|generateLeafletRouteSnapshot|leafletRasterCompositor|captureOwnedLeafletRaster|buildPrintableLeafletMapDataUrl/
    const offenders = SOURCE_DIRS.flatMap((dir) => sourceFiles(path.join(ROOT, dir)))
      .filter((file) => forbidden.test(fs.readFileSync(file, 'utf8')))
      .map((file) => path.relative(ROOT, file))
    expect(offenders).toEqual([])
  })

  it('retains the exact accepted dependency context while removal is deferred', () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')) as {
      dependencies?: Record<string, string>
      devDependencies?: Record<string, string>
    }
    expect(pkg.dependencies?.html2canvas).toBe('^1.4.1')
    expect(pkg.devDependencies?.html2canvas).toBeUndefined()
    const lock = fs.readFileSync(path.join(ROOT, 'yarn.lock'))
    expect(lock.toString('utf8')).toContain('html2canvas@^1.4.1:')
    // Unpublished V29 combined security and SDK compatibility candidate:
    // the 12 map/React closure selectors and resolved entries remain byte-equivalent
    // across the reviewed js-yaml/glob/ws repair and Expo 58.0.21 alignment.
    // Runtime html2canvas fallback remains forbidden.
    expect(createHash('sha256').update(lock).digest('hex')).toBe('5e57ef5b04bba2c7849adb0edcab073350dd561b021fe774a5e44e8ae18ca473')
  })
})
