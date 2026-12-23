import { readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

import { makeTempDir, removeDir, runCli, writeTextFile } from './cli-test-utils'

const { findCanvasSamplingLine } = require('../../scripts/check-image-architecture.js')
const root = resolve(__dirname, '..', '..')
const contourFile = join(root, 'components/games/GameColoringCanvas.web.tsx')
const original = readFileSync(contourFile, 'utf8')
const contourCall = 'const original = context.getImageData(0, 0, SIZE, SIZE)'
const lineOf = (source: string, value: string) => source.split('\n').findIndex(line => line.includes(value)) + 1

describe('image architecture contour read (#4441)', () => {
  it('accepts the actual coloring raster contour read and passes the real guard', () => {
    expect(original).toContain(contourCall)
    expect(findCanvasSamplingLine(original, contourFile)).toBeNull()
    const result = runCli(process.execPath, ['scripts/check-image-architecture.js'], { cwd: root })
    expect(result.status).toBe(0)
    expect(result.stdout).toContain('Image architecture check passed.')
  })

  it('counts only the exact map origin-clean probe and dark tile group transform', () => {
    const file = join(root, 'utils/mapSnapshot/leafletRasterCompositor.ts')
    const source = readFileSync(file, 'utf8')
    expect(findCanvasSamplingLine(source, file)).toBeNull()
    const sample = 'const photoColor = context.getImageData(0, 0, 1, 1)'
    expect(findCanvasSamplingLine(sample + '\n' + source, file)).toBe(1)
    expect(findCanvasSamplingLine(source + '\n' + sample, file)).toBe(lineOf(source + '\n' + sample, sample))
    expect(findCanvasSamplingLine(source + '\n' + source, file)).toBeGreaterThan(source.split('\n').length)
    expect(findCanvasSamplingLine(source.replace('applyOwnedDarkTileFilter(rgba.data)', 'sampleColor(rgba.data)'), file)).not.toBeNull()
    expect(findCanvasSamplingLine(source, join(root, 'utils/mapSnapshot/Other.ts'))).not.toBeNull()
  })

  it('rejects the identical read even in another game feature', () => {
    const other = join(root, 'components/games/OtherGame.tsx')
    expect(findCanvasSamplingLine(original, other)).toBe(lineOf(original, contourCall))
  })

  it('rejects a pixel sampling replacement or a full read not used to label contours', () => {
    const replaced = original.replace(contourCall, 'const original = context.getImageData(0, 0, 1, 1)')
    expect(findCanvasSamplingLine(replaced, contourFile)).toBe(lineOf(replaced, 'context.getImageData'))
    const withoutLabeling = original.replace('const regions = labelColoringRegions(original.data, SIZE, SIZE)', 'const color = sampleColor(original.data)')
    expect(findCanvasSamplingLine(withoutLabeling, contourFile)).toBe(lineOf(withoutLabeling, contourCall))
  })

  it('rejects additional sampling in the same file before and after the allowed read', () => {
    const sample = 'const photoColor = context.getImageData(0, 0, 1, 1)'
    const before = sample + '\n' + original
    const after = original + '\n' + sample
    expect(findCanvasSamplingLine(before, contourFile)).toBe(1)
    expect(findCanvasSamplingLine(after, contourFile)).toBe(lineOf(after, sample))
  })

  it('rejects a second duplicate contour block in the same file', () => {
    const readTwice = original + '\n' + original
    expect(findCanvasSamplingLine(readTwice, contourFile)).toBe(original.split('\n').length + lineOf(original, contourCall))
  })

  it('real guard still fails with file and line for a game calculating photo color', () => {
    const fixture = makeTempDir('image-contour-guard-')
    try {
      const script = 'scripts/check-image-architecture.js'
      writeTextFile(join(fixture, script), readFileSync(join(root, script), 'utf8'))
      writeTextFile(join(fixture, 'components/games/GameColoringCanvas.web.tsx'), original)
      writeTextFile(join(fixture, 'components/games/__image_contour_guard_probe__.tsx'),
        '// #4441 negative probe\nconst photo = context.getImageData(0, 0, 1, 1)\n')
      const result = runCli(process.execPath, [script], { cwd: fixture })
      expect(result.status).not.toBe(0)
      expect(result.stderr).toContain('components/games/__image_contour_guard_probe__.tsx:2')
      expect(result.stderr).toContain('#1264')
      expect(result.stderr).not.toContain('GameColoringCanvas.web.tsx:')
    } finally {
      removeDir(fixture)
    }
  })
})
