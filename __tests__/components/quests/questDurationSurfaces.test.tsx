/**
 * #3540: на хабе города длительность одного квеста печаталась тремя форматами —
 * выбор квеста «1 ч 30 мин» (#3525), карточка каталога «90 мин» с округлением
 * до 5 и заглушкой «1–2 ч» без длины, карточка «квест для города» «~1,5 ч».
 * Теперь все поверхности квеста зовут `formatQuestDuration` из
 * `utils/travelTime.ts` поверх `utils/durationFormat.js`. Тест держит паритет
 * карточек с общим форматтером в пяти локалях и запрещает новую копию ключей
 * длительности в каталоге переводов.
 */
import fs from 'node:fs'
import path from 'node:path'
import React from 'react'
import { render } from '@testing-library/react-native'
import { QueryClientProvider } from '@tanstack/react-query'

import { i18n } from '@/i18n'
import QuestCard from '@/screens/tabs/QuestCard'
import { QuestForCityCard } from '@/components/quests/QuestForCityCard'
import { createTestQueryClient } from '@/__tests__/helpers/testQueryClient'
import { formatQuestDuration } from '@/utils/travelTime'
import type { QuestMeta } from '@/utils/questAdapters'

let mockIsPhone = true

jest.mock('expo-router', () => ({
  router: { push: jest.fn() },
  useRouter: () => ({ push: jest.fn() }),
}))
jest.mock('@/utils/analytics', () => ({ queueAnalyticsEvent: jest.fn() }))
jest.mock('@expo/vector-icons/Feather', () => 'Feather')
jest.mock('@/components/layout/UserAvatar', () => 'UserAvatar')
jest.mock('@/components/ui/ShimmerOverlay', () => ({ ShimmerOverlay: 'ShimmerOverlay' }))
jest.mock('@/components/ui/ImageCardMedia', () => ({ __esModule: true, default: () => null }))
jest.mock('@/hooks/useResponsive', () => ({
  useResponsive: () => ({ isPhone: mockIsPhone }),
  useBreakpoints: () => ({ isPhone: mockIsPhone }),
}))
jest.mock('@/hooks/useQuestsApi', () => ({
  useQuestReviews: () => ({ data: [], isLoading: false, isError: false, refetch: jest.fn() }),
}))

const ROOT = path.resolve(__dirname, '../../..')
const LOCALES = ['ru', 'be', 'uk', 'pl', 'en'] as const
const styles = new Proxy({}, { get: () => ({}) })

const quest = (durationMin?: number): QuestMeta => ({
  id: 'gomel-palace',
  title: 'Тайны дворца',
  points: 8,
  cityId: '19',
  cityName: 'Гомель',
  lat: 52.43,
  lng: 30.99,
  durationMin,
  difficulty: 'easy',
  ratingAvg: 0,
  ratingCount: 0,
  completionsCount: 0,
  isCompletedByMe: false,
  firstCompleter: null,
} as QuestMeta)

const renderCatalogCard = (meta: QuestMeta) => render(
  <QueryClientProvider client={createTestQueryClient()}>
    <QuestCard styles={styles} cardWidth={360} cityId="19" quest={meta} />
  </QueryClientProvider>,
)

describe('#3540 длительность квеста одного вида на всех карточках', () => {
  afterEach(async () => {
    mockIsPhone = true
    await i18n.changeLanguage('ru')
  })

  it.each(LOCALES)('карточки печатают текст общего форматтера (%s)', async (locale) => {
    await i18n.changeLanguage(locale)
    for (const minutes of [45, 60, 75, 90, 150]) {
      const expected = formatQuestDuration(minutes)
      expect(expected).not.toBe('')

      const cityCard = await render(<QuestForCityCard quest={quest(minutes)} />)
      expect(cityCard.getByText(expected)).toBeTruthy()
      await cityCard.unmount()

      for (const isPhone of [true, false]) {
        mockIsPhone = isPhone
        const catalog = await renderCatalogCard(quest(minutes))
        expect(catalog.getAllByText(expected).length).toBeGreaterThan(0)
        await catalog.unmount()
      }
    }
  })

  it('держит русский эталон хаба: 90 минут — «1 ч 30 мин», а не «90 мин» или «~1,5 ч»', async () => {
    const cityCard = await render(<QuestForCityCard quest={quest(90)} />)
    expect(cityCard.getByText('1 ч 30 мин')).toBeTruthy()
    expect(cityCard.queryByText('~1,5 ч')).toBeNull()
    await cityCard.unmount()

    const catalog = await renderCatalogCard(quest(90))
    expect(catalog.getAllByText('1 ч 30 мин').length).toBeGreaterThan(0)
    expect(catalog.queryByText('90 мин')).toBeNull()
  })

  it.each([true, false])('квест без длины не показывает выдуманную длительность (phone=%s)', async (isPhone) => {
    mockIsPhone = isPhone
    const tree = (view: { toJSON: () => unknown }) => JSON.stringify(view.toJSON())
    // Каталог явно показывает неизвестное время (#4559), но не выдумывает число.
    // Городская карточка по-прежнему скрывает отсутствующее время.
    const withDuration = await renderCatalogCard(quest(90))
    expect(tree(withDuration)).toContain('"clock"')
    expect(withDuration.getByText('1 ч 30 мин')).toBeTruthy()
    expect(withDuration.queryByText('Время не указано')).toBeNull()
    await withDuration.unmount()
    const catalog = await renderCatalogCard(quest(undefined))
    expect(catalog.queryByText('1–2 ч')).toBeNull()
    expect(catalog.getByText('Время не указано')).toBeTruthy()
    expect(catalog.queryByText('1 ч 30 мин')).toBeNull()
    expect(tree(catalog)).toContain('"clock"')
    await catalog.unmount()

    const cityWithDuration = await render(<QuestForCityCard quest={quest(90)} />)
    expect(tree(cityWithDuration)).toContain('"clock"')
    await cityWithDuration.unmount()
    const cityCard = await render(<QuestForCityCard quest={quest(0)} />)
    expect(tree(cityCard)).not.toContain('"clock"')
  })

  it('поверхности квеста зовут общий форматтер, а не свою арифметику', () => {
    for (const file of [
      'screens/tabs/QuestCard.tsx',
      'components/quests/QuestForCityCard.tsx',
      'components/MapPage/Map/createMapPopupComponent.tsx',
    ]) {
      const source = fs.readFileSync(path.join(ROOT, file), 'utf8')
      expect(source).toMatch(/import \{ formatQuestDuration \} from '@\/utils\/travelTime'/)
      expect(source).not.toMatch(/durationMin[^\n]*(\/ ?60|\/ ?5\b|formatInteger|formatNumber)/)
    }
  })

  // Новая копия «N мин / N ч / N ч M мин» в каталоге — новая копия логики. Владелец
  // формата — `shared:utils.distanceCalculator.*` (`utils/durationFormat.js`);
  // `seo:utils.questSeo.*` держит паритет тестом `durationFormat.test.ts`.
  // Остальные строки — известные некэвестовые копии (маршрут карты, план поездки,
  // Strava): список только сокращается.
  it('ключей длительности нет вне известных владельцев', () => {
    const { loadSsgCatalogs } = require('@/i18n/babel-inline-plugin')
    const ru: Map<string, string> = loadSsgCatalogs(ROOT).catalogs.get('ru')
    const durationTemplate = /^~?\{\{value1\}\} (мин|ч)( \{\{value2\}\} мин)?$/
    const owners = [...ru.entries()]
      .filter(([, value]) => typeof value === 'string' && durationTemplate.test(value))
      .map(([key]) => key.replace(/\.value1_[^.]+$/, ''))
    expect([...new Set(owners)].sort()).toEqual([
      'map:components.MapPage.Map.PlacePopupCard.usePopupActions',
      'map:components.MapPage.MapMobile.MapMobileTopOverlay',
      'map:components.MapPage.RoutingStatus',
      'profile:components.settings.StravaSettingsSection',
      'seo:utils.questSeo',
      'shared:utils.distanceCalculator',
      'trips:components.trips.planning.tripPlanFormatting',
    ])
  })
})
