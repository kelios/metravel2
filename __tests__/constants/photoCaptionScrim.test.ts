import { Platform } from 'react-native'
import { createHomeHeroStyles } from '@/components/home/homeHeroStyles'
import { getThemedColors } from '@/constants/designSystem'
import { PHOTO_CAPTION_SCRIM } from '@/constants/photoCaptionScrim'

type Rgb = [number, number, number]

function color(value: string) {
  if (value.startsWith('#')) {
    return { rgb: [1, 3, 5].map((index) => parseInt(value.slice(index, index + 2), 16)) as Rgb, alpha: 1 }
  }
  const [r, g, b, alpha = 1] = value.match(/[\d.]+/g)!.map(Number)
  return { rgb: [r, g, b] as Rgb, alpha }
}

const over = (top: ReturnType<typeof color>, bottom: Rgb) =>
  top.rgb.map((channel, index) => channel * top.alpha + bottom[index] * (1 - top.alpha)) as Rgb

const luminance = ([r, g, b]: Rgb) => {
  const linear = (channel: number) => {
    const value = channel / 255
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b)
}

function buildWebStyles(showSideSlider: boolean) {
  const select = jest.spyOn(Platform, 'select').mockImplementation(
    ((spec: Record<string, unknown>) => spec.web ?? spec.default) as typeof Platform.select,
  )
  try {
    return createHomeHeroStyles({
      colors: getThemedColors(false),
      isMobile: !showSideSlider,
      isSmallPhone: false,
      isNarrowLayout: false,
      isTablet: false,
      isDesktop: showSideSlider,
      viewportWidth: showSideSlider ? 1440 : 390,
      showSideSlider,
      sliderHeight: 420,
    }) as Record<string, Record<string, string>>
  } finally {
    select.mockRestore()
  }
}

it.each([false, true])('uses one contrast token for web photo captions (side slider: %s)', (showSideSlider) => {
  const styles = buildWebStyles(showSideSlider)
  expect(styles.slideOverlay.backgroundImage).toBe(PHOTO_CAPTION_SCRIM)
  expect(styles.featuredCardOverlay.backgroundImage).toBe(PHOTO_CAPTION_SCRIM)
  expect(styles.tabletFeaturedOverlay.backgroundImage).toBe(PHOTO_CAPTION_SCRIM)

  const stops = [...PHOTO_CAPTION_SCRIM.matchAll(/(rgba\([^)]+\)) (\d+)%/g)]
    .map(([, fill, position]) => ({ ...color(fill), position: Number(position) }))
  expect(stops.map(({ position }) => position)).toEqual([0, 76, 100])
  const base = over(stops[1], [255, 255, 255])
  const pill = over(color(styles.slideEyebrow.backgroundColor), base)
  const captions = [
    { style: 'slideEyebrowText', background: pill, threshold: 4.5 },
    { style: 'slideSubtitle', background: base, threshold: 4.5 },
    { style: 'slideActionText', background: over(color(styles.slideActionPill.backgroundColor), base), threshold: 4.5 },
    { style: 'featuredCardSubtitle', background: base, threshold: 4.5 },
    { style: 'tabletFeaturedSubtitle', background: base, threshold: 4.5 },
    { style: 'slideTitle', background: base, threshold: 3 },
    { style: 'featuredCardTitle', background: base, threshold: 3 },
    { style: 'tabletFeaturedTitle', background: base, threshold: 3 },
  ]
  const lowContrast = captions.flatMap(({ style, background, threshold }) => {
    const text = over(color(styles[style].color), background)
    const ratio = (luminance(text) + 0.05) / (luminance(background) + 0.05)
    return ratio >= threshold ? [] : [{ style, ratio, threshold }]
  })
  expect(lowContrast).toEqual([])
})
