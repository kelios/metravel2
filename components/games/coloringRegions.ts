/** Raster contour qualification is tied to these published, immutable WebP assets (#4298). */
export const COLORING_ART_REVISION = 'route-tasks-01-ac2549851e0c'
const QUALIFIED_SHEETS = new Set([
  'chocholowska', 'glubokoe', 'isloch', 'lake', 'lida', 'modyn', 'three-crowns', 'yelnya',
])

export function verifiedColoringSource(legacyId: string, coverUrl: string | null): string | null {
  if (!coverUrl || !QUALIFIED_SHEETS.has(legacyId)) return null
  const path = `/travel-games-media/${COLORING_ART_REVISION}/${legacyId}.webp`
  return coverUrl === path || coverUrl === `https://metravel.by${path}` ? path : null
}

type Color = readonly [number, number, number]
export type Paint = ReadonlyMap<number, Color>
type Regions = { width: number; height: number; labels: Int32Array; count: number }
const CONTOUR_LIGHTNESS = 180

/** Four-way connectivity preserves a diagonal boundary. Zero remains unvisited; -1 is ink. */
export function labelColoringRegions(pixels: Uint8ClampedArray, width: number, height: number): Regions {
  const size = width * height
  const labels = new Int32Array(size)
  const queue = new Int32Array(size)
  for (let i = 0; i < size; i += 1) {
    // All qualified drawings are opaque and almost grayscale.
    if (pixels[i * 4] < CONTOUR_LIGHTNESS) labels[i] = -1
  }
  let count = 0
  let tail = 0
  const add = (i: number) => {
    if (labels[i] !== 0) return
    labels[i] = count
    queue[tail++] = i
  }
  for (let i = 0; i < size; i += 1) {
    if (labels[i] !== 0) continue
    count += 1
    tail = 0
    add(i)
    for (let j = 0; j < tail; j += 1) {
      const current = queue[j]
      if (current % width > 0) add(current - 1)
      if (current % width < width - 1) add(current + 1)
      if (current >= width) add(current - width)
      if (current < size - width) add(current + width)
    }
  }
  return { width, height, labels, count }
}

export function paintColoringRegion(paint: Paint, region: number, color: Color): Paint {
  const previous=paint.get(region)
  if(region<=0||previous?.every((channel,i)=>channel===color[i]))return paint
  return new Map(paint).set(region, color)
}

/** Remove one fill; the unchanged original raster supplies its exact appearance. */
export function eraseColoringRegion(paint:Paint,region:number):Paint{
  if(region<=0||!paint.has(region))return paint
  const next=new Map(paint)
  next.delete(region)
  return next
}

/** The original raster stays intact, including the line work, so undo exactly restores it. */
export function renderColoringRegions(original: Uint8ClampedArray, target: Uint8ClampedArray, regions: Regions, paint: Paint): void {
  target.set(original)
  if (paint.size === 0) return
  const colors: (Color | undefined)[] = new Array(regions.count + 1)
  paint.forEach((value, key) => { colors[key] = value })
  for (let i = 0; i < regions.labels.length; i += 1) {
    const color = colors[regions.labels[i]]
    if (!color) continue
    const base = i * 4
    for (let channel = 0; channel < 3; channel += 1) target[base + channel] = original[base + channel] * color[channel] / 255
  }
}
