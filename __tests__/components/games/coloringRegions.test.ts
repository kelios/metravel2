import {
  COLORING_ART_REVISION,
  labelColoringRegions,
  paintColoringRegion,
  renderColoringRegions,
  verifiedColoringSource,
} from '@/components/games/coloringRegions'

const raster = (...lightness: number[]) => Uint8ClampedArray.from(lightness.flatMap(value => [value, value, value, 255]))

describe('#4298 coloring raster', () => {
  it('keeps neighbouring and diagonally touching white regions separate', () => {
    const source = raster(255, 0, 0, 255)
    const result = labelColoringRegions(source, 2, 2)
    expect(Array.from(result.labels)).toEqual([1, -1, -1, 2])
  })

  it('colors the selected region without mutating strokes or the source; undo restores pixels', () => {
    const source = raster(255, 230, 15, 255)
    const result = labelColoringRegions(source, 4, 1)
    const blank = new Map()
    const red = [255, 0, 0] as const
    const painted = paintColoringRegion(blank, 1, red)
    expect(paintColoringRegion(painted, -1, red)).toBe(painted)
    expect(paintColoringRegion(painted, 1, red)).toBe(painted)
    const output = new Uint8ClampedArray(source.length)
    renderColoringRegions(source, output, result, painted)
    expect(Array.from(output)).toEqual([255, 0, 0, 255, 230, 0, 0, 255, 15, 15, 15, 255, 255, 255, 255, 255])
    renderColoringRegions(source, output, result, blank)
    expect(output).toEqual(source)
  })

  it('allows only reviewed public artwork at the qualified revision', () => {
    const qualified = `/travel-games-media/${COLORING_ART_REVISION}/lida.webp`
    expect(verifiedColoringSource('lida', qualified)).toBe(qualified)
    expect(verifiedColoringSource('lida', `https://metravel.by${qualified}`)).toBe(qualified)
    expect(verifiedColoringSource('lida', `https://elsewhere.test${qualified}`)).toBeNull()
    expect(verifiedColoringSource('lida', qualified.replace(COLORING_ART_REVISION, 'future-release'))).toBeNull()
    expect(verifiedColoringSource('nesvizh', qualified.replace('lida', 'nesvizh'))).toBeNull()
  })
})
