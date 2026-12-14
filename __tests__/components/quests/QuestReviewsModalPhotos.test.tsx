/**
 * Показ промодерированных фото игрока в читалке отзывов (#1579).
 * Читалка — единственная поверхность отзывов: её открывают и со страницы
 * квеста (`app/(tabs)/quests/[city]/[questId].tsx:475`), и с карточки квеста
 * (`screens/tabs/QuestCard.tsx:515`).
 */

import { Platform } from 'react-native'
import { act, fireEvent, render as rtlRender } from '@testing-library/react-native'
import { createQueryWrapper } from '../../helpers/testQueryClient'
import QuestReviewsModal from '@/components/quests/QuestReviewsModal'
import type { QuestReview } from '@/api/quests'
import { i18n } from '@/i18n'

// #2133: меню жалобы в рендере зовёт мутации блокировки — нужен QueryClient, как в приложении.
const render = async (ui: Parameters<typeof rtlRender>[0]) =>
  rtlRender(ui, { wrapper: createQueryWrapper().Wrapper })

let mockReviews: QuestReview[] = []

jest.mock('@/components/travel/FullscreenGallery', () => {
  const { View, Pressable } = require('react-native')
  return {
    __esModule: true,
    default: (props: any) => (
      <View testID="review-fullscreen-gallery" {...props}>
        <Pressable testID="review-gallery-close" onPress={props.onClose} />
      </View>
    ),
  }
})

// Плитка фото — обычный потребитель общего примитива медиа, поэтому проверяем
// то, что принадлежит читалке: адрес снимка, режим вписывания и подпись. Сам
// `ImageCardMedia` до загрузки рисует только плейсхолдер, и настоящая картинка
// в тестовом рендере не монтируется вовсе.
jest.mock('@/components/ui/ImageCardMedia', () => {
  const React = require('react')
  const { View } = require('react-native')
  return {
    __esModule: true,
    default: (props: any) => <View testID={props.testID || 'image-card-media'} {...props} />,
  }
})

jest.mock('@/hooks/useQuestsApi', () => ({
  useQuestReviews: () => ({
    data: mockReviews,
    isLoading: false,
    isError: false,
    refetch: jest.fn(),
  }),
}))

jest.mock('@/hooks/useTheme', () => ({
  useThemedColors: () => ({
    text: '#111827',
    textMuted: '#6b7280',
    surface: '#ffffff',
    backgroundSecondary: '#f3f4f6',
    borderLight: '#e5e7eb',
    primary: '#2563eb',
    primaryDark: '#1e40af',
    textOnPrimary: '#ffffff',
  }),
}))

const baseReview = (over: Partial<QuestReview> = {}): QuestReview => ({
  id: 1,
  rating: 5,
  liked: 'Отличный маршрут',
  disliked: '',
  authorName: 'Путешественник',
  authorAvatar: null,
  authorId: null,
  createdAt: null,
  photos: [],
  ...over,
})

describe('QuestReviewsModal photos', () => {
  it('opens the selected photo with only that review’s images and returns to reviews on close', async () => {
    mockReviews = [
      baseReview({ photos: [
        { id: 11, url: 'https://cdn/one.jpg', stepId: null },
        { id: 12, url: 'https://cdn/two.jpg', stepId: null },
      ] }),
      baseReview({ id: 2, photos: [{ id: 13, url: 'https://cdn/other.jpg', stepId: null }] }),
    ]
    const onClose = jest.fn()
    const view = await render(<QuestReviewsModal questId="minsk-cmok" visible onClose={onClose} />)
    // Resolve the real Suspense transition within act instead of polling for
    // the mock gallery during the first (uncached) lazy import of this suite.
    await act(async () => {
      await fireEvent.press(view.getByTestId('quest-review-photo-open-12'))
    })
    const gallery = view.getByTestId('review-fullscreen-gallery')
    expect(gallery.props.initialIndex).toBe(1)
    expect(gallery.props.maxImageSize).toBe(640)
    expect(gallery.props.images).toEqual([
      { url: 'https://cdn/one.jpg', alt: 'Фото из отзыва о квесте' },
      { url: 'https://cdn/two.jpg', alt: 'Фото из отзыва о квесте' },
    ])
    expect(view.queryByTestId('quest-reviews-modal')).toBeNull()
    await fireEvent.press(view.getByTestId('review-gallery-close'))
    expect(view.queryByTestId('review-fullscreen-gallery')).toBeNull()
    expect(view.getByTestId('quest-reviews-modal')).toBeTruthy()
    expect(onClose).not.toHaveBeenCalled()
  })

  it('gives three distinct web preview controls and forwards the selected frame description', async () => {
    const os = Platform.OS
    Object.defineProperty(Platform, 'OS', { configurable: true, value: 'web' })
    try {
      await i18n.changeLanguage('ru')
      mockReviews = [baseReview({ photos: [11, 12, 13].map(id => ({ id, url: `https://cdn/${id}.jpg`, stepId: null })) })]
      const view = await render(<QuestReviewsModal questId="black-ladies" visible onClose={jest.fn()} />)
      for (const [index, id] of [11, 12, 13].entries()) {
        expect(view.getByTestId(`quest-review-photo-open-${id}`).props.accessibilityLabel).toBe(`Фото к отзыву: ${index + 1} из 3`)
        expect(view.getByTestId(`quest-review-photo-${id}`).props.alt).toBe('')
      }
      await fireEvent.press(view.getByTestId('quest-review-photo-open-12'))
      const gallery = await view.findByTestId('review-fullscreen-gallery')
      expect(gallery.props.initialIndex).toBe(1)
      expect(gallery.props.describeFrame(2, 3)).toBe('Фото к отзыву: 2 из 3')
      expect(gallery.props.images.map((image: { alt: string }) => image.alt)).toEqual(['', '', ''])
    } finally {
      Object.defineProperty(Platform, 'OS', { configurable: true, value: os })
    }
  })

  it('clears the gallery when reviews close externally or the quest changes', async () => {
    mockReviews = [baseReview({ photos: [{ id: 11, url: 'https://cdn/one.jpg', stepId: null }] })]
    const onClose = jest.fn()
    const view = await render(<QuestReviewsModal questId="minsk-cmok" visible onClose={onClose} />)
    await fireEvent.press(view.getByTestId('quest-review-photo-open-11'))
    await view.findByTestId('review-fullscreen-gallery')
    await view.rerender(<QuestReviewsModal questId="minsk-cmok" visible={false} onClose={onClose} />)
    expect(view.queryByTestId('review-fullscreen-gallery')).toBeNull()
    await view.rerender(<QuestReviewsModal questId="minsk-cmok" visible onClose={onClose} />)
    expect(view.getByTestId('quest-reviews-modal')).toBeTruthy()
    await fireEvent.press(view.getByTestId('quest-review-photo-open-11'))
    await view.findByTestId('review-fullscreen-gallery')
    await view.rerender(<QuestReviewsModal questId="another-quest" visible onClose={onClose} />)
    expect(view.queryByTestId('review-fullscreen-gallery')).toBeNull()
  })

  it('renders the moderated photos the server returned', async () => {
    mockReviews = [
      baseReview({
        photos: [
          { id: 11, url: 'https://cdn/one.jpg', stepId: null },
          { id: 12, url: 'https://cdn/two.jpg', stepId: 903 },
        ],
      }),
    ]

    const view = await render(<QuestReviewsModal questId="minsk-cmok" visible onClose={jest.fn()} />)

    const gallery = view.getByTestId('quest-review-photos-1')
    expect(gallery).toBeTruthy()

    const tiles = [
      view.getByTestId('quest-review-photo-11'),
      view.getByTestId('quest-review-photo-12'),
    ]
    expect(tiles.map((tile) => tile.props.src)).toEqual([
      'https://cdn/one.jpg',
      'https://cdn/two.jpg',
    ])
    // Инвариант проекта: снимок игрока вписывается целиком, поле — фон слота
    // (docs/RULES.md → Images and placeholders, «No per-surface exception»).
    tiles.forEach((tile) => {
      expect(tile.props.fit).toBe('contain')
      expect(tile.props.alt).toBe('Фото из отзыва о квесте')
    })
  })

  it('renders a review without photos exactly as before, with no empty gallery slot', async () => {
    mockReviews = [baseReview()]

    const view = await render(<QuestReviewsModal questId="minsk-cmok" visible onClose={jest.fn()} />)

    expect(view.getByTestId('quest-review-item-1')).toBeTruthy()
    expect(view.queryByTestId('quest-review-photos-1')).toBeNull()
    expect(view.queryByText('Фото игрока')).toBeNull()
  })
})


describe('QuestReviewsModal rating accessibility (#4037)', () => {
  afterEach(async () => {
    await i18n.changeLanguage('ru')
  })

  it.each([
    ['ru', 'Оценка: 5 из 5', 'Оценка: 2 из 5'],
    ['be', 'Ацэнка: 5 з 5', 'Ацэнка: 2 з 5'],
    ['uk', 'Оцінка: 5 з 5', 'Оцінка: 2 з 5'],
    ['pl', 'Ocena: 5 z 5', 'Ocena: 2 z 5'],
    ['en', 'Rating: 5 out of 5', 'Rating: 2 out of 5'],
  ])('exposes each score once and hides its visual glyphs in %s', async (locale, full, partial) => {
    await i18n.changeLanguage(locale)
    mockReviews = [baseReview(), baseReview({ id: 2, rating: 2 })]

    const view = await render(<QuestReviewsModal questId="minsk-cmok" visible onClose={jest.fn()} />)

    expect(view.getAllByRole('image', { name: full })).toHaveLength(1)
    expect(view.getAllByRole('image', { name: partial })).toHaveLength(1)
    expect(view.queryByText('★')).toBeNull()
    expect(view.queryByText('☆')).toBeNull()
    expect(view.getAllByText('★', { includeHiddenElements: true })).toHaveLength(7)
    expect(view.getAllByText('☆', { includeHiddenElements: true })).toHaveLength(3)
  })

  it('does not expose a rating when there are no reviews', async () => {
    mockReviews = []
    const view = await render(<QuestReviewsModal questId="minsk-cmok" visible onClose={jest.fn()} />)

    expect(view.getByTestId('quest-reviews-empty')).toBeTruthy()
    expect(view.queryByRole('image', { name: /оценка/i })).toBeNull()
    expect(view.queryByTestId('star-rating', { includeHiddenElements: true })).toBeNull()
  })
})
