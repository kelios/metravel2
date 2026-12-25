import { getOnlyHost } from '@/__tests__/helpers/hostQueries'
import { render, fireEvent } from '@testing-library/react-native'
import { Platform } from 'react-native'
import type { TestInstance } from 'test-renderer'
import ArticleListItem from '@/components/article/ArticleListItem'
import type { Article } from '@/types/types'
import { i18n } from '@/i18n'
import { getLocaleDisplayName } from '@/i18n/localeLabels'
import { translate as i18nT } from '@/i18n'

// Mock expo-router
const mockPush = jest.fn()
jest.mock('expo-router', () => ({
  __esModule: true,
  usePathname: () => '/articles',
  router: {
    push: (...args: any[]) => mockPush(...args),
  },
}))

jest.mock('@/components/ui/ImageCardMedia', () => {
  const React = require('react')
  const { View } = require('react-native')
  return {
    __esModule: true,
    default: (props: any) => <View testID={props.testID || 'image-card-media'} {...props} />,
  }
})

// Mock react-native-render-html
jest.mock('react-native-render-html', () => {
  require('react')
  const { Text } = require('react-native')
  return function RenderHTML({ source }: any) {
    return <Text>{source.html}</Text>
  }
})

// Mock react-native-paper components used in ArticleListItem
jest.mock('react-native-paper', () => {
  require('react')
  const { View, Text } = require('react-native')

  const Card = ({ children }: any) => <View>{children}</View>
  Card.Cover = () => <View testID="card-cover" />
  Card.Content = ({ children }: any) => <View>{children}</View>

  return {
    Card,
    Title: ({ children, ...rest }: any) => <Text {...rest}>{children}</Text>,
    Paragraph: ({ children, ...rest }: any) => <Text {...rest}>{children}</Text>,
    Text: ({ children, ...rest }: any) => <Text {...rest}>{children}</Text>,
  }
})

describe('ArticleListItem', () => {
  const mockArticle = {
    id: 1,
    name: 'Test Article',
    description: '<p>Test description</p>',
    article_image_thumb_url: 'https://example.com/image.jpg',
    article_image_thumb_small_url: 'https://example.com/image_small.jpg',
    article_type: { name: 'News' },
  } as any

  beforeEach(() => {
    jest.clearAllMocks()
  })

  it('renders correctly', async () => {
    const { getByText } = await render(<ArticleListItem article={mockArticle} />)
    expect(getByText('Test Article')).toBeTruthy()
  })

  it('retains the legacy excerpt and localized fallback without the travel layout helper', async () => {
    const view = await render(<ArticleListItem article={{ ...mockArticle, description: '<p>One &amp; two.</p><p>Three</p>' }} />)
    expect(view.getByTestId('article-list-excerpt').props.children).toBe('One & two. Three')
    await view.rerender(<ArticleListItem article={{ ...mockArticle, description: '<p><br/></p>' }} />)
    expect(view.getByTestId('article-list-excerpt').props.children).toBe(
      i18nT('travel:components.travel.utils.travelHelpers.naydi_mesto_dlya_puteshestviya_i_podelis_svo_f40626eb'),
    )
  })

  it('navigates to article page when pressed', async () => {
    const { getByText } = await render(<ArticleListItem article={mockArticle} />)
    await fireEvent.press(getByText('Test Article'))
    expect(mockPush).toHaveBeenCalledWith('/article/1?from=%2Farticles')
  })

  it('passes list return href with source to article detail navigation', async () => {
    const { getByText } = await render(
      <ArticleListItem article={mockArticle} returnHref="/articles?from=%2Fmap" />,
    )
    await fireEvent.press(getByText('Test Article'))
    expect(mockPush).toHaveBeenCalledWith('/article/1?from=%2Farticles%3Ffrom%3D%252Fmap')
  })

  it('renders article type when available', async () => {
    const { getByText } = await render(<ArticleListItem article={mockArticle} />)
    expect(getByText('News')).toBeTruthy()
  })

  it('renders without article type', async () => {
    const articleWithoutType = { ...mockArticle, article_type: null }
    const { queryByText } = await render(<ArticleListItem article={articleWithoutType} />)
    expect(queryByText('News')).toBeNull()
  })

  it('uses compact neutral media geometry when an article image is missing', async () => {
    const withImage = await render(<ArticleListItem article={mockArticle} />)
    const imageHeight = withImage.getByTestId('article-list-media').props.height

    const withoutImage = await render(
      <ArticleListItem
        article={{
          ...mockArticle,
          article_image_thumb_url: '',
          article_image_thumb_small_url: undefined,
        }}
      />,
    )
    const placeholder = withoutImage.getByTestId('article-list-media')

    expect(placeholder.props.src).toBeNull()
    expect(placeholder.props.height).toBeLessThan(imageHeight)
  })

  it('renders the catalogue cover when the API omits legacy thumbnail fields (#4106)', async () => {
    const coverUrl = 'https://metravelprod.s3.eu-north-1.amazonaws.com/uploads/1605622377IMG_8266.JPG'
    const article: Article = {
      id: 1,
      name: 'Розыгрыш трех термосов.',
      description: '<p>Сегодня у нас в Минске выпал первый снег.</p>',
      article_type: { id: 1, name: 'Розыгрыш', status: 1, created_at: 0, updated_at: 0 },
      media: { cover: { id: 0, src: coverUrl, variants: { original: coverUrl } } },
    }

    const { getByTestId } = await render(<ArticleListItem article={article} />)

    expect(new URL(getByTestId('article-list-media').props.src).pathname)
      .toBe('/media-resize/uploads/1605622377IMG_8266.JPG')
    expect(getByTestId('article-list-media').props.height).toBeGreaterThan(140)
  })

  it('prefers the catalogue cover rendition to the generic source and legacy thumbnail', async () => {
    const cover = {
      id: 1,
      src: 'https://example.com/master.webp',
      src_cover: 'https://example.com/card.webp',
    }
    const { getByTestId } = await render(
      <ArticleListItem article={{ ...mockArticle, media: { cover } }} />,
    )

    expect(getByTestId('article-list-media').props.src).toBe(cover.src_cover)
  })

  it('uses the original catalogue image if there are no other usable sources', async () => {
    const original = 'https://example.com/archived-cover.jpg'
    const { getByTestId } = await render(
      <ArticleListItem article={{
        ...mockArticle,
        article_image_thumb_url: undefined,
        article_image_thumb_small_url: undefined,
        media: { cover: { id: 1, src: null, variants: { original } } },
      }} />,
    )

    expect(getByTestId('article-list-media').props.src).toBe(original)
  })

  it('normalizes fallback article thumbnail URLs before passing them to media', async () => {
    const { getByTestId } = await render(
      <ArticleListItem
        article={{
          ...mockArticle,
          article_image_thumb_url: undefined,
          article_image_thumb_small_url: '/uploads/article-cover.jpg',
        }}
      />,
    )

    const media = getByTestId('article-list-media')
    expect(media.props.src).toBe('https://metravel.by/uploads/article-cover.jpg')
  })

  it('switches broken article media to compact neutral placeholder after load error', async () => {
    const { getByTestId } = await render(<ArticleListItem article={mockArticle} />)
    const media = getByTestId('article-list-media')
    const imageHeight = media.props.height

    await fireEvent(media, 'onError')

    const placeholder = getByTestId('article-list-media')
    expect(placeholder.props.src).toBeNull()
    expect(placeholder.props.height).toBeLessThan(imageHeight)
  })

  // #1619 — on web the card used to be a plain Pressable with no `href`/link
  // role, so keyboard "next link" navigation, crawlers and native browser
  // actions (open in new tab, copy link address) never saw it even though
  // pointer clicks worked via `router.push`. It is now a real anchor on web
  // (native keeps the original Pressable). Mirrors the equivalent regression
  // coverage in `screens/tabs/QuestCard.tsx` / `TravelListItem`'s own tests.
  describe('web link semantics (#1619)', () => {
    const originalPlatformOS = Platform.OS
    const getWebCardLink = (root: TestInstance) =>
      getOnlyHost(root, (node) => node.type === 'a')

    beforeEach(() => {
      ;(Platform as { OS: string }).OS = 'web'
    })

    afterEach(() => {
      ;(Platform as { OS: string }).OS = originalPlatformOS
    })

    it('renders a real, crawlable anchor with the article href and a title-based accessible name', async () => {
      const { container } = await render(<ArticleListItem article={mockArticle} />)

      const link = getWebCardLink(container)
      expect(link.props.href).toBe('/article/1?from=%2Farticles')
      // The article title is the accessible name — no invented UI phrase, and
      // the excerpt/category text inside stays out of it (matches the Task
      // Contract's "link name берётся из существующего article title").
      expect(link.props['aria-label']).toBe('Test Article')
      // A real `<a href>` is keyboard-focusable natively — unlike the old
      // Pressable-as-div output, no explicit `tabIndex` is needed (or set).
      expect(link.props.tabIndex).toBeUndefined()
    })

    it.each(['en', 'pl', 'be', 'uk', 'ru'] as const)('marks only verified authored archive text and explains its language in %s (#4630)', async locale => {
      await i18n.changeLanguage(locale)
      try {
        const article = { ...mockArticle, slug: 'rozygrysh-trekh-termosov-1', name: 'Розыгрыш трех термосов.', description: '<p>Акция завершена.</p>' }
        const view = await render(<ArticleListItem article={article} />)
        const title = view.getByTestId('article-list-title')
        const excerpt = view.getByTestId('article-list-excerpt')
        const link = getWebCardLink(view.container)
        expect(title.props.lang).toBe('ru')
        expect(excerpt.props.lang).toBe('ru')
        expect(link.props.lang).toBeUndefined()
        expect(link.props['aria-label']).toBeUndefined()
        expect(link.props['aria-labelledby']).toBe(title.props.id)
        const badge = view.getByTestId('article-archive-status')
        expect(badge.props.lang).toBeUndefined()
        expect(view.getByText(i18nT('sharedStatic:article.giveawayClosed'))).toBeTruthy()
        if (locale === 'ru') expect(view.queryByTestId('article-list-language')).toBeNull()
        else {
          const language = view.getByTestId('article-list-language')
          expect(language.props.lang).toBeUndefined()
          expect(language.props.children).toBe(i18nT('sharedStatic:article.contentLanguageNotice', { language: getLocaleDisplayName('ru') }))
          expect(link.props['aria-describedby']).toBe(language.props.id)
        }
      } finally { await i18n.changeLanguage('ru') }
    })

    it('does not infer a locale from unrelated Russian-looking text, and honors explicit metadata', async () => {
      await i18n.changeLanguage('pl')
      try {
        const article = { ...mockArticle, slug: 'unreviewed', name: 'Русский заголовок', description: '<p>Текст</p>' }
        const view = await render(<ArticleListItem article={article} />)
        expect(view.getByTestId('article-list-title').props.lang).toBe('')
        expect(view.getByTestId('article-list-excerpt').props.lang).toBe('')
        expect(view.getByTestId('article-list-language').props.children).toBe('Język artykułu jest nieznany.')
        await view.rerender(<ArticleListItem article={{ ...article, content_locale: 'uk' }} />)
        expect(view.getByTestId('article-list-title').props.lang).toBe('uk')
        expect(view.getByTestId('article-list-excerpt').props.lang).toBe('uk')
      } finally { await i18n.changeLanguage('ru') }
    })

    it('uses client routing for a primary click and leaves modified clicks to the browser', async () => {
      const { container } = await render(<ArticleListItem article={mockArticle} />)
      const link = getWebCardLink(container)

      const primaryPreventDefault = jest.fn()
      await fireEvent(link, 'click', { button: 0, preventDefault: primaryPreventDefault })
      expect(primaryPreventDefault).toHaveBeenCalledTimes(1)
      expect(mockPush).toHaveBeenCalledWith('/article/1?from=%2Farticles')

      mockPush.mockClear()
      const modifiedPreventDefault = jest.fn()
      await fireEvent(link, 'click', {
        button: 0,
        ctrlKey: true,
        preventDefault: modifiedPreventDefault,
      })
      // A real `href` lets the browser open a new tab on its own — nothing to
      // intercept, so the router must stay untouched.
      expect(modifiedPreventDefault).not.toHaveBeenCalled()
      expect(mockPush).not.toHaveBeenCalled()
    })

    it('activates on Space, the one key anchors do not handle natively', async () => {
      const { container } = await render(<ArticleListItem article={mockArticle} />)
      const link = getWebCardLink(container)

      const preventDefault = jest.fn()
      await fireEvent(link, 'keyDown', { key: ' ', preventDefault })
      expect(preventDefault).toHaveBeenCalledTimes(1)
      expect(mockPush).toHaveBeenCalledWith('/article/1?from=%2Farticles')
    })

    it('keeps the whole card inside a single anchor with no nested interactive descendants', async () => {
      const { container } = await render(<ArticleListItem article={mockArticle} />)

      const links = container.queryAll((node) => node.type === 'a')
      expect(links).toHaveLength(1)

      const [link] = links
      const nestedInteractive = link.queryAll(
        (node) =>
          node !== link &&
          (node.type === 'a' ||
            typeof node.props?.onPress === 'function' ||
            node.props?.role === 'button' ||
            node.props?.accessibilityRole === 'button'),
      )
      expect(nestedInteractive).toHaveLength(0)
    })
  })
})
