import React from 'react'
import { StyleSheet } from 'react-native'
import { render } from '@testing-library/react-native'
import HomeHeroPopularSection from '@/components/home/HomeHeroPopularSection'

// #3591: в сеточной web-ветке рамка фото считается из ширины и 3:2. Фиксированная
// высота `imageCardImage` (165) раньше перекрывала `aspectRatio`, и кадр 3:2 стоял
// в рамке 172×165 с серыми полями сверху и снизу.
const mockMediaStyles: unknown[] = []
jest.mock('@/components/ui/ImageCardMedia', () => ({
  __esModule: true,
  default: (props: { style?: unknown }) => {
    mockMediaStyles.push(props.style)
    return null
  },
}))
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: jest.fn() }),
  Link: ({ children }: any) => children,
}))

const image = (title: string) => ({
  source: { uri: `/${title}.webp` },
  alt: title,
  title,
  subtitle: `${title} subtitle`,
  href: `/travels/${title}`,
  dominantColor: '#5e676a',
})

const styles = {
  imageCard: { width: 240 },
  imageCardGrid: {},
  imageCardImage: { width: 240, height: 165 },
  imageCardContent: {},
  imageCardTitle: {},
  imageCardSubtitle: {},
  popularSection: {},
  popularTitleRow: {},
  popularTitle: {},
  popularGrid: {},
}

const renderSection = (responsiveWeb: boolean) =>
  render(
    <HomeHeroPopularSection
      responsiveWeb={responsiveWeb}
      hideFeatured
      colors={{ primary: '#000', primaryDark: '#000' } as any}
      styles={styles}
      isWeb
      useMobileGrid
      popularCardWidth={172}
      popularCardHeight={115}
      bookImages={['featured', 'a', 'b', 'c', 'd'].map(image) as any}
      onOpenArticle={jest.fn()}
    />,
  )

describe('HomeHeroPopularSection grid image frame (#3591)', () => {
  beforeEach(() => {
    mockMediaStyles.length = 0
  })

  it('responsive web grid frame follows the 3:2 ratio instead of the fixed height', async () => {
    await renderSection(true)
    expect(mockMediaStyles).toHaveLength(4)
    for (const style of mockMediaStyles) {
      const flat = StyleSheet.flatten(style as any)
      expect(flat).toMatchObject({ width: '100%', height: 'auto', aspectRatio: 3 / 2 })
    }
  })

  it('non-responsive grid keeps the explicit card size', async () => {
    await renderSection(false)
    expect(mockMediaStyles).toHaveLength(4)
    for (const style of mockMediaStyles) {
      expect(StyleSheet.flatten(style as any)).toMatchObject({ width: 172, height: 115 })
    }
  })
})
