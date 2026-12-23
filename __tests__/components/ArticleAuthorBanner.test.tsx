import { StyleSheet } from 'react-native'
import { fireEvent, render } from '@testing-library/react-native'

import ArticleAuthorBanner, { resolveArticleAuthor } from '@/components/article/ArticleAuthorBanner'

const mockPush = jest.fn()

jest.mock('expo-router', () => ({
  useRouter: () => ({ push: mockPush }),
}))

jest.mock('@/hooks/useTheme', () => ({
  useThemedColors: () => ({
    background: '#fff',
    surface: '#fff',
    border: '#ddd',
    primary: '#ff7043',
    primaryDark: '#e64a19',
    primaryText: '#35644f',
    primarySoft: '#fff3e0',
    primaryAlpha30: '#ff70434d',
    text: '#111',
    textSecondary: '#666',
    textOnPrimary: '#fff',
  }),
}))

describe('ArticleAuthorBanner', () => {
  beforeEach(() => {
    jest.clearAllMocks()
  })

  it('resolves author from user payload first', () => {
    expect(resolveArticleAuthor({
      name: 'Article',
      description: '',
      article_image_thumb_url: '',
      article_image_thumb_small_url: '',
      article_type: {} as any,
      user: {
        id: 42,
        first_name: 'Юлия',
        last_name: 'Савран',
      },
      userName: 'Legacy Name',
    })).toEqual({ name: 'Юлия Савран', userId: '42' })
  })

  it('opens travels by author when author id exists', async () => {
    const { getByText, getByLabelText, getByRole } = await render(
      <ArticleAuthorBanner
        article={{
          name: 'Article',
          description: '',
          article_image_thumb_url: '',
          article_image_thumb_small_url: '',
          article_type: {} as any,
          user: {
            id: 42,
            name: 'Анна Автор',
          },
        }}
      />,
    )

    expect(getByText('Анна Автор')).toBeTruthy()
    expect(getByRole('button', { name: 'Открыть путешествия автора Анна Автор' })).toBeTruthy()
    expect(StyleSheet.flatten(getByText('Путешествия автора').props.style).color).toBe('#35644f')

    await fireEvent.press(getByLabelText('Открыть путешествия автора Анна Автор'))

    expect(mockPush).toHaveBeenCalledWith('/search?user_id=42')
  })

  it('does not render a fake author when backend does not provide author fields', async () => {
    const { queryByText } = await render(
      <ArticleAuthorBanner
        article={{
          id: 1,
          name: 'Розыгрыш трех термосов.',
          description: '',
          article_image_thumb_url: '',
          article_image_thumb_small_url: '',
          article_type: {} as any,
        }}
      />,
    )

    expect(queryByText('Автор путешествия')).toBeNull()
    expect(queryByText('Путешествия автора')).toBeNull()
  })
})

it('shows existing public name with the role and keeps the original filter link (web fallback)', async () => {
  const article = {
    name: 'Archived giveaway',
    description: '',
    article_image_thumb_url: '',
    article_image_thumb_small_url: '',
    article_type: {} as any,
    author_id: 1,
  }
  const screen = await render(<ArticleAuthorBanner article={article} publicName="" />)
  expect(screen.getAllByText('Автор путешествия')).toHaveLength(1)
  await screen.rerender(<ArticleAuthorBanner article={article} publicName="Анна Путешественница" />)
  expect(screen.getByText('Анна Путешественница')).toBeTruthy()
  expect(screen.getAllByText('Автор путешествия')).toHaveLength(1)
  await fireEvent.press(screen.getByLabelText('Открыть путешествия автора Анна Путешественница'))
  expect(mockPush).toHaveBeenLastCalledWith('/search?user_id=1')
})
