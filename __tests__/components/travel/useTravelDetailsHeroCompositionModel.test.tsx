import { act, renderHook } from '@testing-library/react-native'
import { Platform } from 'react-native'

import { useTravelDetailsHeroCompositionModel } from '@/components/travel/details/hooks/useTravelDetailsHeroCompositionModel'

describe('useTravelDetailsHeroCompositionModel', () => {
  const originalOS = Platform.OS

  afterEach(() => {
    Object.defineProperty(Platform, 'OS', { value: originalOS, configurable: true })
  })

  const renderModel = async (webHeroLoaded: boolean) =>
    await renderHook(() =>
      useTravelDetailsHeroCompositionModel({
        firstImg: { url: 'https://example.com/hero.jpg' },
        heroSliderImages: [{ url: 'https://example.com/hero.jpg' }, { url: 'https://example.com/second.jpg' }],
        isMobile: false,
        renderSlider: true,
        sliderUpgradeAllowed: true,
        webHeroLoaded,
      }),
    )

  it('does not mount the web slider under the LCP overlay before the LCP image loads', async () => {
    Object.defineProperty(Platform, 'OS', { value: 'web', configurable: true })

    const { result } = await renderModel(false)

    expect(result.current.shouldRenderWebOptimizedHero).toBe(true)
    expect(result.current.shouldRenderWebSlider).toBe(false)
  })

  it('opens and closes the selected desktop frame', async () => {
    Object.defineProperty(Platform, 'OS', { value: 'web', configurable: true })
    const { result } = await renderModel(true)
    await act(() => result.current.handleImagePress(1))
    expect(result.current.fullscreenVisible).toBe(true)
    expect(result.current.fullscreenIndex).toBe(1)
    await act(() => result.current.handleCloseFullscreen())
    expect(result.current.fullscreenVisible).toBe(false)
  })

  it('allows the web slider after the LCP image has loaded', async () => {
    Object.defineProperty(Platform, 'OS', { value: 'web', configurable: true })

    const { result } = await renderModel(true)

    expect(result.current.shouldRenderWebSlider).toBe(true)
  })
})
