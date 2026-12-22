/**
 * @jest-environment jsdom
 */

import React from 'react'
import { Platform } from 'react-native'
import { act, render } from '@testing-library/react-native'
import AsyncStorage from '@react-native-async-storage/async-storage'

import type { QuestsCatalogRoute } from '@/screens/tabs/QuestsScreen'

const mockUseIsFocused = jest.fn(() => true)
const mockReplace = jest.fn()
const mockPush = jest.fn()
// #2654: страница города — экран каталога с городом из URL. Сам каталог здесь
// заглушка: проверяется то, что роут ему передаёт (срез, SEO, текст под сеткой).
let mockCatalogRoute: QuestsCatalogRoute | null = null
let mockCityParam = 'rome'
let mockUiLanguage = 'ru'
let mockLegacyCityId: number | undefined

const WALK_MODEL = {
  places: [
    {
      questId: 'rome-forum',
      questTitle: 'Квест по Риму: Форум',
      pointIndex: 0,
      title: 'Площадь Кампидольо',
      location: 'Площадь Кампидольо на Капитолийском холме',
      sentences: ['Площадь спроектировал Микеланджело, и это его единственный градостроительный проект.'],
      openingHours: '',
      ticketPrice: '',
      isMuseum: false,
    },
  ],
  otherPlaces: [],
  routes: [],
}

jest.mock('expo-router', () => ({
  Link: ({ children }: { children?: React.ReactNode }) => children ?? null,
  // #2896: неизвестный город рисует QuestNotFoundScreen со своим заголовком стека.
  Stack: { Screen: () => null },
  useIsFocused: () => mockUseIsFocused(),
  useLocalSearchParams: () => ({ city: mockCityParam }),
  useNavigation: () => ({ setOptions: jest.fn() }),
  useRouter: () => ({ replace: mockReplace, push: mockPush }),
}))

jest.mock('@expo/vector-icons/Feather', () => () => null)

// #2896: сам экран «не найдено» покрыт `__tests__/components/quests/QuestNotFoundScreen.test.tsx`;
// здесь проверяется только ветка маршрута (экран вместо редиректа). Лёгкая заглушка
// вместо ленивого дерева с сеткой популярных — холодная компиляция того дерева
// не укладывалась в таймаут теста.
jest.mock('@/components/quests/QuestNotFoundScreen', () => {
  const { View } = require('react-native')
  return { __esModule: true, default: () => <View testID="quest-not-found" /> }
})

jest.mock('@/components/seo/LazyInstantSEO', () => ({
  __esModule: true,
  default: () => null,
}))

jest.mock('@/components/quests/QuestCityLandingSections', () => ({
  __esModule: true,
  default: () => null,
}))

jest.mock('@/components/quests/TravelsForQuestSection', () => ({
  __esModule: true,
  default: () => null,
}))

jest.mock('@/screens/tabs/QuestsScreen', () => ({
  __esModule: true,
  default: ({ route }: { route: QuestsCatalogRoute }) => {
    mockCatalogRoute = route
    return <>{route.seo}{route.footer}</>
  },
}))

jest.mock('@/screens/tabs/QuestsScreen.styles', () => ({
  getStyles: () => ({ root: {}, questsGrid: {} }),
}))

jest.mock('@/hooks/useQuestsApi', () => {
  const quests = [
    {
      id: 'rome-forum',
      cityId: '121',
      cityName: 'Рим',
      title: 'Квест по Риму: Форум',
      lat: 41.89,
      lng: 12.49,
    },
    {
      id: 'naples-port',
      cityId: '140',
      cityName: 'Неаполь',
      title: 'Квест по Неаполю: Порт',
      lat: 40.85,
      lng: 14.27,
    },
  ]

  return {
    useQuestsList: () => ({ loading: false, quests: quests.map((quest) => ({
      ...quest, cityLegacyIds: mockLegacyCityId === undefined || quest.cityId !== '121' ? [] : [mockLegacyCityId],
    })) }),
  }
})

jest.mock('@/hooks/useQuestReturnVisit', () => ({
  useQuestReturnVisit: () => undefined,
}))

// #1569: заметки о местах приходят из бандлов квестов. Здесь проверяется
// жизненный цикл меты и заголовка, поэтому загрузка бандлов заменена её
// результатом — и её отсутствием в отдельном кейсе ниже.
const mockUseQuestCityWalk = jest.fn(() => ({ walk: WALK_MODEL, settled: true }) as unknown)

jest.mock('@/hooks/useQuestCityWalk', () => ({
  useQuestCityWalk: (...args: unknown[]) => mockUseQuestCityWalk(...(args as [])),
}))

jest.mock('@/hooks/useQuestCatalogResponsiveModel', () => ({
  useQuestCatalogResponsiveModel: () => ({ cardWidth: 404, cardColumns: 2 }),
}))

jest.mock('@/hooks/useResponsive', () => ({
  useBreakpoints: () => ({ width: 1280, isMobile: false }),
}))

jest.mock('@/hooks/useTheme', () => ({
  useTheme: () => ({ activeSeasonalTheme: null }),
  useThemedColors: () => ({
    primary: '#227744',
    primaryDark: '#115533',
    primarySoft: '#e8f5ec',
    primaryAlpha30: '#2277444d',
    primaryText: '#174d2e',
    text: '#17251e',
    textMuted: '#5f756c',
    textSubtle: '#71857b',
  }),
}))

// #3236: head города собирает общий билдер `buildQuestCityLandingMeta`; его
// подписи — RU-каталог questSeo.json, остальные ключи экрана — сами ключи.
jest.mock('@/i18n/LocaleProvider', () => {
  const questSeoRu = require('@/i18n/locales/ru/questSeo.json') as Record<string, string>
  const t = (key: string, params: Record<string, unknown> = {}) => {
    const template = questSeoRu[key.replace(/^seo:/, '')]
    if (!template) return key
    return template.replace(/\{\{(\w+)\}\}/g, (_, name: string) => String(params[name] ?? ''))
  }

  return {
    useTranslation: () => ({ t, i18n: { language: mockUiLanguage } }),
  }
})

import QuestsByCityScreen from '@/app/(tabs)/quests/[city]/index'

const GENERIC_DESCRIPTION = 'Generic description'
const CITY_WALK_INTENT_TITLE = 'Рим: городские квесты-прогулки с заданиями | MeTravel'
const CITY_WALK_INTENT_DESCRIPTION = 'Выберите маршрут с заданиями по городу «Рим». Прогулка на улице, без гида и бронирования, в любой день. Начать можно бесплатно. Смотрите время и точки на карте.'
const PROJECTION_META = {
  title: 'Опубликованный заголовок Рима | MeTravel',
  description: 'Опубликованное описание Рима из проекции.',
  locale: 'ru',
}
const DESCRIPTION_SELECTORS = [
  'meta[name="description"]',
  'meta[property="og:description"]',
  'meta[name="twitter:description"]',
]

const expectSingleDescriptionSet = (content: string) => {
  for (const selector of DESCRIPTION_SELECTORS) {
    const nodes = document.querySelectorAll(selector)
    expect(nodes).toHaveLength(1)
    expect(nodes[0].getAttribute('content')).toBe(content)
  }
}

describe('quest city SEO focus lifecycle', () => {
  const originalPlatform = Platform.OS

  beforeAll(() => {
    Object.defineProperty(Platform, 'OS', { value: 'web', configurable: true })
  })

  afterAll(() => {
    Object.defineProperty(Platform, 'OS', { value: originalPlatform, configurable: true })
  })

  beforeEach(() => {
    jest.useFakeTimers()
    mockUseIsFocused.mockReturnValue(true)
    mockCityParam = 'rome'
    mockUiLanguage = 'ru'
    mockLegacyCityId = undefined
    mockReplace.mockClear()
    mockPush.mockClear()
    mockCatalogRoute = null
    mockUseQuestCityWalk.mockReturnValue({ walk: WALK_MODEL, settled: true })
    document.body.innerHTML = ''
    document.head.innerHTML = [
      `<meta name="description" content="${GENERIC_DESCRIPTION}">`,
      '<meta name="description" content="Generic duplicate">',
      `<meta property="og:description" content="${GENERIC_DESCRIPTION}">`,
      '<meta property="og:description" content="Generic duplicate">',
      `<meta name="twitter:description" content="${GENERIC_DESCRIPTION}">`,
      '<meta name="twitter:description" content="Generic duplicate">',
    ].join('')
  })

  afterEach(() => {
    document.head.innerHTML = ''
    jest.useRealTimers()
  })

  it.each(['web', 'android', 'ios'] as const)('resolves a retired city segment on %s without a server redirect', async (platform) => {
    Object.defineProperty(Platform, 'OS', { value: platform, configurable: true })
    mockLegacyCityId = 92
    mockCityParam = '92'
    const screen = await render(<QuestsByCityScreen />)
    expect(mockReplace).not.toHaveBeenCalled()
    expect(mockUseQuestCityWalk).toHaveBeenCalledWith(
      expect.arrayContaining([expect.objectContaining({ cityId: '121' })]),
      { enabled: platform === 'web' },
    )
    await screen.unmount()
    Object.defineProperty(Platform, 'OS', { value: 'web', configurable: true })
  })

  it('deduplicates focused city descriptions and restores the generic head across blur/refocus/unmount', async () => {
    const screen = await render(<QuestsByCityScreen />)

    expectSingleDescriptionSet(CITY_WALK_INTENT_DESCRIPTION)

    mockUseIsFocused.mockReturnValue(false)
    await screen.rerender(<QuestsByCityScreen />)
    expectSingleDescriptionSet(GENERIC_DESCRIPTION)

    mockUseIsFocused.mockReturnValue(true)
    await screen.rerender(<QuestsByCityScreen />)
    expectSingleDescriptionSet(CITY_WALK_INTENT_DESCRIPTION)

    await screen.unmount()
    expectSingleDescriptionSet(GENERIC_DESCRIPTION)
  })

  // #2090: страна → город → «назад» в браузере уводило в /quests. popstate делает
  // resetRoot к записи истории до первого визита города, и скрытый, ещё
  // смонтированный экран города получает пустой алиас. Пустой алиас скрытого
  // экрана — не «город не найден».
  it('keeps a hidden city landing with a history-reset alias from redirecting', async () => {
    const screen = await render(<QuestsByCityScreen />)

    mockUseIsFocused.mockReturnValue(false)
    mockCityParam = ''
    await screen.rerender(<QuestsByCityScreen />)

    mockUseIsFocused.mockReturnValue(true)
    mockCityParam = 'rome'
    await screen.rerender(<QuestsByCityScreen />)

    expect(mockReplace).not.toHaveBeenCalled()
  })

  // #2896: неизвестный алиас больше не уводит в каталог — экран «квест не найден»
  // (noindex) остаётся на адресе пользователя с выходом в каталог и популярными.
  it('shows the not-found screen for an unknown city alias instead of redirecting (#2896)', async () => {
    // Ленивый экран «не найдено» резолвится промисом; фейковые таймеры набора его не пропускают.
    jest.useRealTimers()
    mockCityParam = 'unknown-city'
    const screen = await render(<QuestsByCityScreen />)

    expect(await screen.findByTestId('quest-not-found')).toBeTruthy()
    expect(mockReplace).not.toHaveBeenCalled()
  })

  // #3236: опубликованный head города — единственный источник после гидрации;
  // экран не собирает поверх серверного свой текст.
  it('keeps the published projection head instead of rebuilding it', async () => {
    const screen = await render(<QuestsByCityScreen projectionMeta={PROJECTION_META} />)

    expectSingleDescriptionSet(PROJECTION_META.description)
    expect(mockCatalogRoute?.seo).toMatchObject({
      props: expect.objectContaining({ title: PROJECTION_META.title, description: PROJECTION_META.description }),
    })
    await screen.unmount()
  })

  // Посадочные публикуются только на RU: при другом языке интерфейса русский
  // head проекции не ставится, его собирает запасной путь через i18n.
  it('ignores the RU projection head when the interface language differs', async () => {
    mockUiLanguage = 'en'
    const screen = await render(<QuestsByCityScreen projectionMeta={PROJECTION_META} />)

    const props = (mockCatalogRoute?.seo as React.ReactElement<{ title: string; description: string }>).props
    expect(props.title).not.toBe(PROJECTION_META.title)
    expect(props.description).not.toBe(PROJECTION_META.description)
    expect(props.description).not.toBe(CITY_WALK_INTENT_DESCRIPTION)
    expect(props.title).toBe('Рим: квесты-прогулки — Площадь Кампидольо | MeTravel')
    await screen.unmount()
  })

  it('builds the approved RU walking intent head without the «что посмотреть» formula (#4362)', async () => {
    await render(<QuestsByCityScreen />)

    const props = (mockCatalogRoute?.seo as React.ReactElement<{ title: string; description: string }>).props
    expect(props.title).toBe(CITY_WALK_INTENT_TITLE)
    expect(props.description).toBe(CITY_WALK_INTENT_DESCRIPTION)
    expect(`${props.title} ${props.description}`).not.toContain('что посмотреть')
  })

  it('removes city descriptions on blur when the previous head had none', async () => {
    document.head.innerHTML = ''
    const screen = await render(<QuestsByCityScreen />)

    expectSingleDescriptionSet(CITY_WALK_INTENT_DESCRIPTION)

    mockUseIsFocused.mockReturnValue(false)
    await screen.rerender(<QuestsByCityScreen />)
    for (const selector of DESCRIPTION_SELECTORS) {
      expect(document.querySelectorAll(selector)).toHaveLength(0)
    }
  })

  /**
   * Статический блок — единственное место, где заметки о городе есть до того,
   * как рантайм получит бандлы. Снять его раньше — значит на это время оставить
   * отрендеренную страницу без того самого содержания, ради которого она
   * переписана (#1569).
   */
  it('keeps the static city section until the runtime notes are loaded', async () => {
    mockUseQuestCityWalk.mockReturnValueOnce({ walk: null, settled: false })
    document.body.innerHTML =
      '<section data-ssg-quest-city="true"><h1>Static city heading</h1></section>'

    await render(<QuestsByCityScreen />)

    expect(document.querySelector('section[data-ssg-quest-city="true"]')).not.toBeNull()
  })

  // #2754: заметки встают над маршрутами и соседями; подвал, нарисованный до
  // окончательного набора заметок, уезжал бы вниз под ними.
  it('holds the city footer until the walk notes are settled', async () => {
    mockUseQuestCityWalk.mockReturnValue({ walk: null, settled: false })
    await render(<QuestsByCityScreen />)
    expect(mockCatalogRoute?.footer).toBeNull()

    mockUseQuestCityWalk.mockReturnValue({ walk: WALK_MODEL, settled: true })
    await render(<QuestsByCityScreen />)
    expect(mockCatalogRoute?.footer).toBeTruthy()
  })

  it('removes only the stale shared SSG section once the runtime notes are loaded', async () => {
    document.body.innerHTML = [
      '<section data-ssg-quest-city="true"><h1>Static city heading</h1></section>',
      '<h1 data-unrelated-heading="true">Unrelated heading</h1>',
    ].join('')
    document.head.insertAdjacentHTML(
      'beforeend',
      '<style data-ssg-quest-city-style="true">[data-ssg-quest-city]{display:none}</style>',
    )

    await render(<QuestsByCityScreen />)

    expect(document.querySelector('section[data-ssg-quest-city="true"]')).toBeNull()
    expect(document.querySelector('style[data-ssg-quest-city-style="true"]')).toBeNull()
    expect(document.querySelector('h1[data-unrelated-heading="true"]')?.textContent).toBe('Unrelated heading')
  })

  it('renders the catalog with the URL city as its fixed slice, own SEO and copy below the grid', async () => {
    await render(<QuestsByCityScreen />)

    expect(mockCatalogRoute?.selectionId).toBe('121')
    expect(mockCatalogRoute?.seo).toBeTruthy()
    expect(mockCatalogRoute?.footer).toBeTruthy()
  })

  it('leaves to another city page, or hands any other slice to /quests', async () => {
    await render(<QuestsByCityScreen />)

    await act(() => mockCatalogRoute?.onLeave('140'))
    expect(mockPush).toHaveBeenCalledWith('/quests/naples')

    mockPush.mockClear()
    await act(async () => {
      mockCatalogRoute?.onLeave('__all__')
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(await AsyncStorage.getItem('quests_pending_selection_v1')).toBe('__all__')
    expect(mockPush).toHaveBeenCalledWith('/quests')
  })
})
