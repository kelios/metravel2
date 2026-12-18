import React from 'react'
import { render } from '@testing-library/react-native'
import { Platform } from 'react-native'
import HomeHero from '@/components/home/HomeHero'

// #4010, #4307: автосмена слайдов включается только на широкой книге и без
// reduced motion. Флаг решает и загрузку чанка паузы, поэтому при reduced
// motion он обязан быть выключен с первого рендера, а не после эффекта.
const mockViewport = { width: 1440, height: 900, isDesktop: true, isPortrait: false }
const mockAutoplayFlags: boolean[] = []
jest.mock('react-native/Libraries/Utilities/Platform', () => ({
  __esModule: true,
  default: { OS: 'web', select: (options: any) => options.web ?? options.default },
  OS: 'web', select: (options: any) => options.web ?? options.default,
}))
jest.mock('expo-router', () => ({ useRouter: () => ({ push: jest.fn() }) }))
jest.mock('@/components/home/useHomeViewport', () => ({ useHomeViewport: () => mockViewport }))
jest.mock('@/utils/analytics')
jest.mock('@/utils/externalLinks')
jest.mock('@/components/ui/ImageCardMedia', () => ({
  __esModule: true,
  default: () => null,
  isIOSSafariUserAgent: () => false,
}))
jest.mock('@/components/home/HomeHeroBookLayout', () => ({
  __esModule: true,
  default: (props: { sliderAutoplay?: boolean }) => {
    mockAutoplayFlags.push(Boolean(props.sliderAutoplay))
    return null
  },
}))

const originalMatchMedia = window.matchMedia
const setReducedMotion = (reduce: boolean) => {
  window.matchMedia = ((query: string) => ({
    matches: reduce && query === '(prefers-reduced-motion: reduce)',
    media: query,
    addEventListener: jest.fn(),
    removeEventListener: jest.fn(),
  })) as unknown as typeof window.matchMedia
}

beforeEach(() => {
  mockAutoplayFlags.length = 0
  jest.spyOn(Platform, 'select').mockImplementation((options: any) => options.web ?? options.default)
})

afterEach(() => {
  window.matchMedia = originalMatchMedia
  jest.restoreAllMocks()
})

it('turns the slider autoplay on for the wide desktop book', async () => {
  Object.assign(mockViewport, { width: 1440, height: 900, isDesktop: true })
  setReducedMotion(false)
  await render(<HomeHero />)
  expect(mockAutoplayFlags.length).toBeGreaterThan(0)
  expect(mockAutoplayFlags[mockAutoplayFlags.length - 1]).toBe(true)
})

it('never turns it on with reduced motion, not even for the first render', async () => {
  Object.assign(mockViewport, { width: 1440, height: 900, isDesktop: true })
  setReducedMotion(true)
  await render(<HomeHero />)
  expect(mockAutoplayFlags.length).toBeGreaterThan(0)
  expect(mockAutoplayFlags).not.toContain(true)
})

it('keeps it off below the book layout width', async () => {
  Object.assign(mockViewport, { width: 900, height: 900, isDesktop: false })
  setReducedMotion(false)
  await render(<HomeHero />)
  expect(mockAutoplayFlags).not.toContain(true)
})
