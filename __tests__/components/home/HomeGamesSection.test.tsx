import { fireEvent, render, screen, within } from '@testing-library/react-native'
import { Platform } from 'react-native'

import HomeGamesSection from '@/components/home/HomeGamesSection'
import { parseGameActivityCard, type GameActivity } from '@/components/games/gameActivity'
import { i18n } from '@/i18n'
import { homeColoringPresentation } from '@/components/home/homeColoringMetadata'
import { getLocaleDisplayName } from '@/i18n/localeLabels'
import { gameActivityTitle } from '@/components/games/gameActivityText'
import { apiGame, manifestGames } from './homeGamesFixtures'

jest.mock('@/components/ui/ImageCardMedia', () => (props: Record<string, unknown>) =>
  require('react').createElement(require('react-native').View, { ...props, testID: 'game-art' }))

type CatalogState = { data: GameActivity[] | undefined; isPending: boolean; isError: boolean }
let mockCatalog: CatalogState = { data: undefined, isPending: true, isError: false }
jest.mock('@/components/games/useGameActivities', () => ({
  useGameCatalog: () => ({ ...mockCatalog, refetch: jest.fn() }),
}))
let mockToday = new Date(2026, 11, 20, 12)
jest.mock('@/hooks/useLocalCalendarDate', () => ({ useLocalCalendarDate: () => mockToday }))
const mockAnalytics = jest.fn()
jest.mock('@/utils/analytics', () => ({
  queueAnalyticsEvent: (name: string, params: Record<string, unknown>) => mockAnalytics(name, params),
  sendAnalyticsEvent: (name: string, params: Record<string, unknown>) => mockAnalytics(name, params),
}))
jest.mock('expo-router', () => {
  const mockReact = require('react')
  return {
    router: { push: jest.fn() },
    Link: ({ href, asChild, children, ...props }: any) => (asChild
      ? mockReact.cloneElement(mockReact.Children.only(children), { ...props, href })
      : mockReact.createElement('a', { ...props, href }, children)),
  }
})

const hrefOf = (testID: string) => screen.getByTestId(testID).props.href
const activity = (id: string) => manifestGames.find(item => item.id === id) as GameActivity
/** Действие общей карточки занятия: ссылка «Открыть» на страницу занятия. */
const openLink = (id: string) => screen.getByLabelText(`Открыть: ${gameActivityTitle(activity(id)).text}`)

describe('HomeGamesSection (#4283)', () => {
  beforeEach(() => {
    mockAnalytics.mockClear()
    mockToday = new Date(2026, 11, 20, 12)
  })

  it('draws nothing while the catalog is read: the slot keeps the reserve', async () => {
    mockCatalog = { data: undefined, isPending: true, isError: false }
    await render(<HomeGamesSection />)
    expect(screen.queryByTestId('home-games')).toBeNull()
    expect(screen.queryByTestId('home-games-empty')).toBeNull()
  })

  it.each([
    ['an empty catalog', { data: [], isPending: false, isError: false }],
    ['a failed catalog', { data: undefined, isPending: false, isError: true }],
    ['a catalog with nothing playable on the home page', {
      data: manifestGames.filter(item => item.kind === 'route-tasks'), isPending: false, isError: false,
    }],
  ] as const)('renders only the empty marker for %s: no section, no reserved space', async (_label, state) => {
    mockCatalog = { ...state, data: state.data ? [...state.data] : undefined }
    await render(<HomeGamesSection />)
    expect(screen.queryByTestId('home-games')).toBeNull()
    const marker = screen.getByTestId('home-games-empty')
    expect(marker.props.dataSet).toEqual({ homeGames: 'empty' })
    expect(mockAnalytics).not.toHaveBeenCalled()
  })

  it('shows three cards with the seasonal title and links to the activity pages from the slot', async () => {
    mockCatalog = { data: manifestGames, isPending: false, isError: false }
    await render(<HomeGamesSection />)
    const section = screen.getByTestId('home-games')
    expect(section.props.dataSet).toEqual({ homeGames: 'ready', homeGamesSeason: 'winter' })
    expect(screen.getByText('В дорогу на зимние каникулы')).toBeTruthy()
    const covers = screen.getAllByTestId('game-art', { includeHiddenElements: true })
    expect(covers).toHaveLength(3)
    for (const cover of covers) {
      expect(cover.props.source).toBeTruthy()
      expect(cover.props.fit).toBe('contain')
      expect(cover.props.width / cover.props.height).toBe(1.5)
    }
    expect(screen.getAllByText(/изображение создано ИИ/i)).toHaveLength(3)
    for (const id of ['quiz-belarus', 'gorodskie-sledopyty', 'raskraska-belarus-polsha']) {
      expect(screen.getByTestId(`home-games-card-${id}`)).toBeTruthy()
    }
    expect(openLink('quiz-belarus').props.href).toBe('/games/quiz-belarus?from=slot')
    expect(openLink('gorodskie-sledopyty').props.href).toBe('/games/gorodskie-sledopyty?from=slot')
    const coloringPdf = screen.getByRole('button', { name: 'Поделиться PDF: Раскраска в дорогу' })
    expect(within(coloringPdf).getByText('PDF')).toBeTruthy()
    expect(hrefOf('home-games-catalog')).toBe('/games')
    expect(screen.getByText('Викторина')).toBeTruthy()
    expect(screen.getByText('Игра для прогулки')).toBeTruthy()
    expect(screen.getByText('Раскраска')).toBeTruthy()
  })

  it('keeps a download label with the document title on web', async () => {
    const os = jest.replaceProperty(Platform, 'OS', 'web')
    try {
      mockCatalog = { data: manifestGames, isPending: false, isError: false }
      await render(<HomeGamesSection />)
      const title = gameActivityTitle(activity('raskraska-belarus-polsha')).text
      expect(screen.getByRole('button', { name: `Скачать PDF · А4: ${title} · ${i18n.t('gamesStatic:homeColoringPdfLanguage', { language: getLocaleDisplayName('ru') })}` })).toBeTruthy()
    } finally {
      os.restore()
    }
  })

  it('keeps the kind and the conditions in the hint of the card link, not only «Открыть: …» (#4410)', async () => {
    mockCatalog = { data: manifestGames, isPending: false, isError: false }
    await render(<HomeGamesSection />)
    // На native короткое имя ссылки сворачивает дочерний текст: вид и условия идут подсказкой.
    const hint = openLink('gorodskie-sledopyty').props.accessibilityHint as string
    expect(hint).toContain('Игра для прогулки')
    expect(hint).toMatch(/От \d+ лет/)
    expect(openLink('quiz-belarus').props.accessibilityHint).toContain('Викторина')
  })

  it('keeps the general title outside the holiday windows', async () => {
    mockToday = new Date(2027, 1, 14, 12)
    mockCatalog = { data: manifestGames, isPending: false, isError: false }
    await render(<HomeGamesSection />)
    expect(screen.getByText('Игры в дорогу')).toBeTruthy()
    expect(screen.getByTestId('home-games').props.dataSet.homeGamesSeason).toBe('default')
  })

  it('marks a generated cover and sends slot clicks with the home placement', async () => {
    mockCatalog = {
      data: [apiGame('quiz-mir', { coverUrl: 'https://metravel.by/travel-games-media/r/mir.webp', coverOrigin: 'generated' })],
      isPending: false,
      isError: false,
    }
    await render(<HomeGamesSection />)
    expect(screen.getByText('Изображение создано ИИ')).toBeTruthy()
    await fireEvent.press(screen.getByLabelText('Открыть: quiz-mir'))
    expect(mockAnalytics).toHaveBeenCalledWith('game_slot_click', expect.objectContaining({
      event_label: 'home', placement: 'home', context_type: 'catalog', context_id: '',
      activities_count: 1, kinds: 'quiz', activity_id: 'quiz-mir', kind: 'quiz', position: 1,
    }))
    await fireEvent.press(screen.getByTestId('home-games-catalog'))
    expect(mockAnalytics).toHaveBeenLastCalledWith('game_slot_click', expect.objectContaining({
      placement: 'home', activity_id: '', kind: 'catalog', position: 2,
    }))
  })
})


const coloring = (locale: unknown, pdfLocale: unknown, title = 'Мирский замок', languageNeutral = true) => {
  const parsed = parseGameActivityCard({
    slug: 'raskraska-mir-courtyard-well-6-10', kind: 'coloring', edition: 3, title,
    language_neutral: languageNeutral, content_locale: locale, print_locale: pdfLocale,
    print_url: 'https://metravel.by/travel-games-media/r1/mir.pdf', age_min: 6, age_max: 10,
  })
  if (!parsed) throw new Error('invalid coloring fixture')
  return parsed
}

describe('home truthful coloring metadata (#4632)', () => {
  afterEach(async () => { await i18n.changeLanguage('ru') })
  it.each(['ru', 'be', 'uk', 'pl', 'en'] as const)('uses localized numeric age and honest independent title/PDF language in %s', async locale => {
    await i18n.changeLanguage(locale)
    const raw = coloring('ru', 'pl')
    const view = homeColoringPresentation(raw, locale)!
    expect(view.title).toEqual({ text: raw.title, lang: 'ru' })
    expect(view.note).toContain('6–10')
    expect(view.note).toContain(getLocaleDisplayName('pl'))
    if (locale !== 'ru') expect(view.note).toContain(getLocaleDisplayName('ru'))
    const translated = coloring(locale, 'pl', 'Verified localized title')
    expect(homeColoringPresentation(translated, locale)?.title).toEqual({ text: 'Verified localized title', lang: locale })
    expect(translated.printUrl).toBe(raw.printUrl)
    const unknown = coloring(undefined, 'fr')
    expect(unknown.contentLocale).toBe('ru') // legacy fallback must not become metadata evidence
    expect(homeColoringPresentation(unknown, locale)?.title.lang).toBeUndefined()
    expect(homeColoringPresentation(unknown, locale)?.pdfContext).toBe(
      [i18n.t('gamesStatic:homeColoringMetadataUnknown'), i18n.t('gamesStatic:homeColoringPdfUnknown')].join(' · '),
    )
    // Actual public receipt: the selected Mir PDF is explicitly Russian and
    // NON-neutral. This local fixture models those exact flags, not PDF bytes.
    const realShape = coloring('ru', 'ru', 'Мирский замок: колодец во дворе', false)
    const actual = homeColoringPresentation(realShape, locale)!
    expect(realShape.languageNeutral).toBe(false)
    expect(realShape.printUrl).toBe(raw.printUrl)
    expect(actual.title).toEqual({ text: realShape.title, lang: 'ru' })
    expect(actual.note).toContain('6–10')
    expect(actual.pdfContext).toContain(i18n.t('gamesStatic:homeColoringPdfLanguage', { language: getLocaleDisplayName('ru') }))
    if (locale !== 'ru') expect(actual.pdfContext).toContain(i18n.t('gamesStatic:homeColoringMetadataLanguage', { language: getLocaleDisplayName('ru') }))
    const missing = coloring(undefined, undefined, 'Unknown provenance', false)
    expect(missing.contentLocale).toBe('ru') // parsing fallback is not proof
    expect(missing.coloringMetadataLocale).toBeNull()
    expect(homeColoringPresentation(missing, locale)?.title.lang).toBeUndefined()
    expect(homeColoringPresentation(missing, locale)?.pdfContext).toBe(
      [i18n.t('gamesStatic:homeColoringMetadataUnknown'), i18n.t('gamesStatic:homeColoringPdfUnknown')].join(' · '),
    )
    expect(homeColoringPresentation({ ...raw, kind: 'quiz' }, locale)).toBeUndefined()
    expect(homeColoringPresentation({ ...raw, printUrl: null }, locale)).toBeUndefined()
  })
  it.each([true, false])('renders home fallback and PDF action in English with unchanged title and age (neutral=%s)', async languageNeutral => {
    const os = jest.replaceProperty(Platform, 'OS', 'web')
    try {
      await i18n.changeLanguage('en')
      const item = coloring('ru', 'ru', 'Мирский замок', languageNeutral)
      mockCatalog = { data: [item], isPending: false, isError: false }
      await render(<HomeGamesSection />)
      expect(screen.getByText('Мирский замок')).toBeTruthy()
      expect(screen.getByText(/Ages 6–10.*Title language:.*PDF language:/)).toBeTruthy()
      expect(screen.getByRole('button', { name: /Мирский замок.*Title language:.*PDF language:/ })).toBeTruthy()
    } finally { os.restore() }
  })
})
