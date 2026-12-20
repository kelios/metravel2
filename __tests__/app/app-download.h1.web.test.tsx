import { render } from '@testing-library/react-native'
import { Platform } from 'react-native'

// #1617: /app previously had 11+ real <h1> tags — a hidden sr-only duplicate
// reusing the SEO title (removed here) plus every section/item Heading in the
// feature grid and install steps rendering as <h1> due to the Typography.tsx
// aria-level bug (fixed separately). This locks in exactly one level-1
// heading: the visible hero.
jest.mock('expo-router', () => ({
  useIsFocused: () => true,
  // `LinkPressable` офлайн-библиотеки (#4389).
  Link: require('../helpers/expoRouterMock').mockExpoRouterLink,
  router: require('../helpers/expoRouterMock').mockExpoRouterSingleton,
}))
jest.mock('@/components/layout/CustomHeader', () => () => null)
jest.mock('@/components/seo/LazyInstantSEO', () => () => null)

const originalPlatform = Platform.OS
;(Platform as { OS: string }).OS = 'web'
const AppDownloadScreen: typeof import('@/app/app').default = require('@/app/app').default

describe('AppDownloadScreen single H1 (#1617)', () => {
  afterAll(() => { (Platform as { OS: string }).OS = originalPlatform })
  it('has exactly one level-1 heading: the visible hero title', async () => {
    const { container } = await render(<AppDownloadScreen />)

    const level1Headers = new Set(
      container
        .queryAll((node) => node.props.accessibilityRole === 'header')
        .filter((node) => node.props['aria-level'] === 1)
        .map((node) => String(node.props.children)),
    )
    expect(Array.from(level1Headers)).toEqual(['MeTravel — путешествия в кармане'])
  })

  it('renders the feature-grid and install-step section and item headings as H2 and H3, not H1', async () => {
    const { container } = await render(<AppDownloadScreen />)

    const level2 = container
      .queryAll((node) => node.props.accessibilityRole === 'header')
      .filter((node) => node.props['aria-level'] === 2)
      .map((node) => String(node.props.children))
    const level3 = container
      .queryAll((node) => node.props.accessibilityRole === 'header')
      .filter((node) => node.props['aria-level'] === 3)
      .map((node) => String(node.props.children))

    expect(level2).toEqual(expect.arrayContaining(['Что внутри', 'Как установить']))
    expect(level3).toEqual(
      expect.arrayContaining([
        'Карта мест', 'Городские квесты', 'Путеводители', 'Своё избранное', // feature grid
        'Откройте App Store или Google Play', 'Установите приложение', 'Откройте приложение', // install steps
      ]),
    )
  })
})
