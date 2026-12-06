/**
 * @jest-environment jsdom
 */

import { within } from '@testing-library/react-native'
import { render as renderTree, act, fireEvent } from '@testing-library/react-native'
import type { RenderResult } from '@testing-library/react-native'
import { Platform } from 'react-native'

import SliderWeb from '@/components/travel/Slider.web'

const images = Array.from({ length: 6 }, (_, index) => ({
  id: `img-${index + 1}`,
  url: `https://example.com/img-${index + 1}.jpg`,
}))

async function measureSliderLayout(tree: RenderResult, width = 981) {
  const wrapper = within(tree.container).getByTestId('slider-wrapper', { includeHiddenElements: true })
  await act(async () => {
    wrapper.props.onLayout({ nativeEvent: { layout: { width } } })
  })
}

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ left: 0, right: 0, top: 0, bottom: 0 }),
}))

jest.mock('react-native', () => {
  const RN = jest.requireActual('react-native')
  return {
    ...RN,
    useWindowDimensions: jest.fn(() => ({ width: 1200, height: 900, scale: 1, fontScale: 1 })),
  }
})

jest.mock('@/components/ui/ImageCardMedia', () => {
  const React = require('react')

  return {
    __esModule: true,
    isIOSWebKitUserAgent: (userAgent: string, maxTouchPoints = 0) => {
      const normalizedUserAgent = String(userAgent || '')
      return /iPad|iPhone|iPod/i.test(normalizedUserAgent) || (
        /Macintosh/i.test(normalizedUserAgent) && maxTouchPoints > 1
      )
    },
    prefetchImage: jest.fn(() => Promise.resolve()),
    default: (props: any) =>
      React.createElement('mock-image-card-media', {
        ...props,
        ...(props?.imageProps || {}),
        fetchPriority: props?.priority === 'high' ? 'high' : 'auto',
      }),
  }
})

describe('Slider (web) blur background', () => {
  const originalPlatform = Platform.OS
  const originalUserAgent = window.navigator.userAgent
  const originalMaxTouchPoints = window.navigator.maxTouchPoints
  const reactNative = jest.requireMock('react-native')
  const useWindowDimensionsMock = reactNative.useWindowDimensions as jest.Mock

  beforeEach(() => {
    ;(Platform as any).OS = 'web'
    useWindowDimensionsMock.mockReturnValue({ width: 1200, height: 900, scale: 1, fontScale: 1 })
  })

  afterEach(() => {
    ;(Platform as any).OS = originalPlatform
    Object.defineProperty(window.navigator, 'userAgent', {
      value: originalUserAgent,
      configurable: true,
    })
    Object.defineProperty(window.navigator, 'maxTouchPoints', {
      value: originalMaxTouchPoints,
      configurable: true,
    })
  })

  it('renders slider with blurBackground prop passed to Slide component', async () => {
    let tree: RenderResult
    await act(async () => {
      tree = await renderTree(
        <SliderWeb
          images={[{ id: 'img-1', url: 'https://example.com/img.jpg' }] as any}
          showArrows={false}
          showDots={false}
          autoPlay={false}
          preloadCount={0}
          blurBackground
        />,
      )
    })

    // Verify slider renders with slide content
    expect(within(tree.container).getByTestId('slider-stack', { includeHiddenElements: true })).toBeTruthy()
    expect(within(tree.container).getByTestId('slider-wrapper', { includeHiddenElements: true })).toBeTruthy()
    const firstImage = within(tree.container).getByTestId('slider-image-0', { includeHiddenElements: true })
    expect(firstImage).toBeTruthy()
    expect(firstImage.props.blurBackground).toBe(true)
    expect(firstImage.props.allowCriticalWebBlur).toBe(true)
  })

  it('mounts the first slide with the exact cover selected by the browser', async () => {
    const cover = 'https://example.com/cover-720.webp'
    const tree = await renderTree(
      <SliderWeb images={images} autoPlay={false} firstImagePreloaded firstImageSrc={cover} />,
    )
    await measureSliderLayout(tree, 981)

    const first = within(tree.container).getByTestId('slider-image-0', { includeHiddenElements: true })
    expect(first.props.src).toBe(cover)
    expect(first.props.webResponsiveSource).toEqual({ src: cover })
  })

  it('renders slider without blur when blurBackground is disabled', async () => {
    let tree: RenderResult
    await act(async () => {
      tree = await renderTree(
        <SliderWeb
          images={[{ id: 'img-1', url: 'https://example.com/img.jpg' }] as any}
          showArrows={false}
          showDots={false}
          autoPlay={false}
          preloadCount={0}
          blurBackground={false}
        />,
      )
    })

    // Verify slider renders correctly
    expect(within(tree.container).getByTestId('slider-stack', { includeHiddenElements: true })).toBeTruthy()
    expect(within(tree.container).getByTestId('slider-image-0', { includeHiddenElements: true })).toBeTruthy()
  })

  it('keeps slide 0 rendered after navigating to index 2 on web', async () => {
    let tree: RenderResult
    await act(async () => {
      tree = await renderTree(
        <SliderWeb
          images={images.map((image, index) => ({ ...image, caption: `Photo ${index + 1}` }))}
          showArrows
          showDots={false}
          autoPlay={false}
          preloadCount={0}
          blurBackground={false}
        />,
      )
    })
    await measureSliderLayout(tree!)

    const nextButton = within(tree.container).getByTestId('slider-arrow-next', { includeHiddenElements: true })

    await act(async () => {
      await fireEvent.press(nextButton)
    })

    await act(async () => {
      await fireEvent.press(nextButton)
    })

    expect(within(tree.container).getByTestId('slider-image-0', { includeHiddenElements: true })).toBeTruthy()
    expect(within(tree.container).getByTestId('slider-image-2', { includeHiddenElements: true })).toBeTruthy()
    expect(within(tree.container).getByText('03')).toBeTruthy()
    expect(within(tree.container).getByText('Photo 3')).toBeTruthy()
  })

  it('mounts only the active slide window on web', async () => {
    let tree: RenderResult
    await act(async () => {
      tree = await renderTree(
        <SliderWeb
          images={images as any}
          showArrows
          showDots={false}
          autoPlay={false}
          preloadCount={0}
          blurBackground={false}
        />,
      )
    })
    await measureSliderLayout(tree!)

    const nextButton = within(tree.container).getByTestId('slider-arrow-next', { includeHiddenElements: true })

    await act(async () => {
      await fireEvent.press(nextButton)
    })
    await act(async () => {
      await fireEvent.press(nextButton)
    })
    await act(async () => {
      await fireEvent.press(nextButton)
    })

    for (let index = 1; index <= 5; index += 1) {
      expect(within(tree.container).getByTestId(`slider-image-${index}`, { includeHiddenElements: true })).toBeTruthy()
    }
    expect(within(tree.container).queryAllByTestId('slider-image-0', { includeHiddenElements: true })).toHaveLength(0)
  })

  it('keeps initial unmeasured slides inside the track instead of stretching each slide to full track width', async () => {
    let tree: RenderResult
    await act(async () => {
      tree = await renderTree(
        <SliderWeb
          images={images as any}
          showArrows={false}
          showDots={false}
          autoPlay={false}
          preloadCount={0}
          blurBackground
        />,
      )
    })

    const firstSlide = within(tree.container).getByTestId('slider-slide-0', { includeHiddenElements: true })
    const firstImage = within(tree.container).getByTestId('slider-image-0', { includeHiddenElements: true })

    expect(firstSlide.props.style).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ width: `${100 / images.length}%` }),
      ]),
    )
    expect(firstImage.props.width).toBe('100%')
  })

  it('keeps the immediate swipe target eager before wider web prefetch is enabled', async () => {
    let tree: RenderResult
    await act(async () => {
      tree = await renderTree(
        <SliderWeb
          images={images as any}
          showArrows={false}
          showDots={false}
          autoPlay={false}
          preloadCount={0}
          blurBackground={false}
        />,
      )
    })
    await measureSliderLayout(tree!)

    const firstImage = within(tree.container).getByTestId('slider-image-0', { includeHiddenElements: true })
    const secondImage = within(tree.container).getByTestId('slider-image-1', { includeHiddenElements: true })

    expect(firstImage.props.loading).toBe('eager')
    expect(firstImage.props.fetchPriority).toBe('high')
    expect(secondImage.props.loading).toBe('eager')
    expect(secondImage.props.fetchPriority).toBe('high')
  })

  it('uses manifest aspect ratio and prepares a square slide before it becomes active', async () => {
    const imagesWithManifestRatio = [
      {
        id: 5051,
        url: 'https://example.com/portrait-1.jpg',
        media: { id: 5051, width: 768, height: 1024, aspect_ratio: 0.75 },
      },
      {
        id: 5056,
        url: 'https://example.com/portrait-2.jpg',
        media: { id: 5056, width: 768, height: 1024, aspect_ratio: 0.75 },
      },
      {
        id: 5059,
        url: 'https://example.com/square.jpg',
        media: { id: 5059, width: 1024, height: 1024, aspect_ratio: 1 },
      },
    ]

    let tree: RenderResult
    await act(async () => {
      tree = await renderTree(
        <SliderWeb
          images={imagesWithManifestRatio}
          showArrows
          showDots={false}
          autoPlay={false}
          preloadCount={0}
          blurBackground
          contentAspectRatio={16 / 9}
        />,
      )
    })
    await measureSliderLayout(tree!, 390)

    const squareWhileDistant = within(tree!.container).getByTestId('slider-image-2', { includeHiddenElements: true })
    expect(squareWhileDistant.props.contentAspectRatio).toBe(1)
    expect(squareWhileDistant.props.allowCriticalWebBlur).toBe(false)

    const nextButton = within(tree!.container).getByTestId('slider-arrow-next', { includeHiddenElements: true })
    await act(async () => {
      await fireEvent.press(nextButton)
    })

    const squareWhileAdjacent = within(tree!.container).getByTestId('slider-image-2', { includeHiddenElements: true })
    expect(squareWhileAdjacent.props.contentAspectRatio).toBe(1)
    expect(squareWhileAdjacent.props.allowCriticalWebBlur).toBe(true)
    expect(squareWhileAdjacent.props.loading).toBe('eager')

    await act(async () => {
      await fireEvent.press(nextButton)
    })

    const squareWhileActive = within(tree!.container).getByTestId('slider-image-2', { includeHiddenElements: true })
    expect(squareWhileActive.props.contentAspectRatio).toBe(1)
    expect(squareWhileActive.props.allowCriticalWebBlur).toBe(true)
  })

  it('leaves an unknown slide ratio unset so natural image dimensions can resolve its gutters', async () => {
    let tree: RenderResult
    await act(async () => {
      tree = await renderTree(
        <SliderWeb
          images={[
            { id: 'known', url: 'https://example.com/known.jpg', width: 1600, height: 900 },
            { id: 'unknown', url: 'https://example.com/unknown.jpg' },
          ]}
          showArrows
          showDots={false}
          autoPlay={false}
          preloadCount={0}
          blurBackground
          contentAspectRatio={16 / 9}
        />,
      )
    })
    await measureSliderLayout(tree!, 390)

    const unknownWhileAdjacent = within(tree!.container).getByTestId('slider-image-1', { includeHiddenElements: true })
    expect(unknownWhileAdjacent.props.contentAspectRatio).toBeUndefined()
    expect(unknownWhileAdjacent.props.allowCriticalWebBlur).toBe(true)
    expect(unknownWhileAdjacent.props.loading).toBe('eager')

    const nextButton = within(tree!.container).getByTestId('slider-arrow-next', { includeHiddenElements: true })
    await act(async () => {
      await fireEvent.press(nextButton)
    })

    const unknownWhileActive = within(tree!.container).getByTestId('slider-image-1', { includeHiddenElements: true })
    expect(unknownWhileActive.props.contentAspectRatio).toBeUndefined()
    expect(unknownWhileActive.props.allowCriticalWebBlur).toBe(true)
  })

  it('raises preload count on mobile viewport widths for faster swipe response', async () => {
    useWindowDimensionsMock.mockReturnValue({ width: 390, height: 844, scale: 1, fontScale: 1 })

    let tree: RenderResult
    await act(async () => {
      tree = await renderTree(
        <SliderWeb
          images={images as any}
          showArrows={false}
          showDots={false}
          autoPlay={false}
          preloadCount={0}
          blurBackground={false}
        />,
      )
    })
    await measureSliderLayout(tree!, 390)

    const secondImage = within(tree.container).getByTestId('slider-image-1', { includeHiddenElements: true })
    expect(secondImage.props.loading).toBe('eager')
    expect(secondImage.props.fetchPriority).toBe('high')
  })

  it('keeps blur rendering inside slide media instead of a separate shared backdrop track', async () => {
    let tree: RenderResult
    await act(async () => {
      tree = await renderTree(
        <SliderWeb
          images={images as any}
          showArrows={false}
          showDots={false}
          autoPlay={false}
          preloadCount={0}
          blurBackground
        />,
      )
    })

    const separateBackdrop = within(tree.container).queryAllByTestId('slider-shared-blur-backdrop', { includeHiddenElements: true })
    expect(separateBackdrop).toHaveLength(0)

    const firstImage = within(tree.container).getByTestId('slider-image-0', { includeHiddenElements: true })
    expect(firstImage.props.blurBackground).toBe(true)
  })

  it('passes a per-slide recycling key so web blur backdrop remounts on slide change', async () => {
    let tree: RenderResult
    await act(async () => {
      tree = await renderTree(
        <SliderWeb
          images={images as any}
          showArrows
          showDots={false}
          autoPlay={false}
          preloadCount={0}
          blurBackground
        />,
      )
    })
    await measureSliderLayout(tree!)

    const firstImage = within(tree.container).getByTestId('slider-image-0', { includeHiddenElements: true })
    expect(firstImage.props.recyclingKey).toContain('slider-slide-0-')
    expect(firstImage.props.recyclingKey).toContain('img-1.jpg')

    const nextButton = within(tree.container).getByTestId('slider-arrow-next', { includeHiddenElements: true })

    await act(async () => {
      await fireEvent.press(nextButton)
    })

    const secondImage = within(tree.container).getByTestId('slider-image-1', { includeHiddenElements: true })
    expect(secondImage.props.recyclingKey).toContain('slider-slide-1-')
    expect(secondImage.props.recyclingKey).toContain('img-2.jpg')
  })

  it('keeps slide blur surround enabled on iPhone Safari mobile web', async () => {
    Object.defineProperty(window.navigator, 'userAgent', {
      value:
        'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
      configurable: true,
    })
    Object.defineProperty(window.navigator, 'maxTouchPoints', {
      value: 5,
      configurable: true,
    })

    let tree: RenderResult
    await act(async () => {
      tree = await renderTree(
        <SliderWeb
          images={[{ id: 'img-1', url: 'https://example.com/img.jpg' }] as any}
          showArrows={false}
          showDots={false}
          autoPlay={false}
          preloadCount={0}
          blurBackground
        />,
      )
    })
    await measureSliderLayout(tree!)

    const firstImage = within(tree.container).getByTestId('slider-image-0', { includeHiddenElements: true })
    expect(firstImage.props.blurBackground).toBe(true)
    expect(firstImage.props.allowCriticalWebBlur).toBe(true)
    expect(firstImage.props.revealOnLoadOnly).toBe(true)
    expect(firstImage.props.showImmediately).toBe(false)
  })

  it('waits for the sharp slide in Chrome on iPhone too', async () => {
    Object.defineProperty(window.navigator, 'userAgent', {
      value:
        'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/138.0.7204.119 Mobile/15E148 Safari/604.1',
      configurable: true,
    })
    Object.defineProperty(window.navigator, 'maxTouchPoints', {
      value: 5,
      configurable: true,
    })

    let tree: RenderResult
    await act(async () => {
      tree = await renderTree(
        <SliderWeb
          images={[{ id: 'img-1', url: 'https://example.com/img.jpg' }] as any}
          showArrows={false}
          showDots={false}
          autoPlay={false}
          preloadCount={0}
          blurBackground
        />,
      )
    })
    await measureSliderLayout(tree!)

    const firstImage = within(tree!.container).getByTestId('slider-image-0', { includeHiddenElements: true })
    expect(firstImage.props.revealOnLoadOnly).toBe(true)
    expect(firstImage.props.showImmediately).toBe(false)
    expect(firstImage.props.loading).toBe('eager')
    expect(firstImage.props.fetchPriority).toBe('high')
  })

  it('keeps only the in-track previous frame after navigating without duplicating overlay media', async () => {
    let tree: RenderResult
    await act(async () => {
      tree = await renderTree(
        <SliderWeb
          images={images as any}
          showArrows
          showDots={false}
          autoPlay={false}
          preloadCount={0}
          blurBackground={false}
          firstImagePreloaded
        />,
      )
    })
    await measureSliderLayout(tree!)

    const nextButton = within(tree.container).getByTestId('slider-arrow-next', { includeHiddenElements: true })

    await act(async () => {
      await fireEvent.press(nextButton)
    })

    const previousFrameInstances = tree.container.queryAll(
      (node: any) =>
        node.type === 'mock-image-card-media' &&
        typeof node.props?.src === 'string' &&
        node.props.src.includes('img-1.jpg'),
    { includeSelf: true })

    expect(previousFrameInstances).toHaveLength(1)
  })

  it('does not add a duplicate previous-frame overlay when blur background mode is enabled', async () => {
    let tree: RenderResult
    await act(async () => {
      tree = await renderTree(
        <SliderWeb
          images={images as any}
          showArrows
          showDots={false}
          autoPlay={false}
          preloadCount={0}
          blurBackground
          firstImagePreloaded
        />,
      )
    })
    await measureSliderLayout(tree!)

    const nextButton = within(tree.container).getByTestId('slider-arrow-next', { includeHiddenElements: true })

    await act(async () => {
      await fireEvent.press(nextButton)
    })

    const previousFrameInstances = tree.container.queryAll(
      (node: any) =>
        node.type === 'mock-image-card-media' &&
        typeof node.props?.src === 'string' &&
        node.props.src.includes('img-1.jpg'),
    { includeSelf: true })

    expect(previousFrameInstances).toHaveLength(1)
  })

  it('does not report the first slide as loaded before the actual image onLoad fires', async () => {
    const onFirstImageLoad = jest.fn()

    let tree: RenderResult
    await act(async () => {
      tree = await renderTree(
        <SliderWeb
          images={[{ id: 'img-1', url: 'https://example.com/img.jpg' }] as any}
          showArrows={false}
          showDots={false}
          autoPlay={false}
          preloadCount={0}
          blurBackground={false}
          firstImagePreloaded
          onFirstImageLoad={onFirstImageLoad}
        />,
      )
    })

    expect(onFirstImageLoad).not.toHaveBeenCalled()

    const firstSlideImage = within(tree.container).getByTestId('slider-image-0', { includeHiddenElements: true })

    await act(async () => {
      firstSlideImage.props.onLoad()
    })

    expect(onFirstImageLoad).toHaveBeenCalledTimes(1)
  })

  it('forwards backend data placeholder and suppresses its LQIP URL', async () => {
    let tree: RenderResult
    await act(async () => {
      tree = await renderTree(
        <SliderWeb
          images={[{
            id: 'img-1',
            url: 'https://example.com/img.jpg',
            media: {
              id: 1,
              blurhash: 'LEHL6nWB2yk8pyo0adR*.7kCMdnj',
              dominant_color: '#123456',
              lqip_url: 'https://example.com/img-lqip.jpg',
            },
          }] as any}
          showArrows={false}
          showDots={false}
          autoPlay={false}
          preloadCount={0}
          blurBackground
        />,
      )
    })

    const image = within(tree!.container).getByTestId('slider-image-0', { includeHiddenElements: true })
    expect(image.props.placeholderBlurhash).toBe('LEHL6nWB2yk8pyo0adR*.7kCMdnj')
    // Оба поля прокидываются вместе: web заливает поля цветом, native рисует blurhash.
    expect(image.props.placeholderColor).toBe('#123456')
    // #1167: `placeholderSrc` больше не прокидывается вовсе — LQIP-файл был вторым
    // сетевым запросом на тот же слот.
    expect(image.props.placeholderSrc).toBeUndefined()
  })
})
