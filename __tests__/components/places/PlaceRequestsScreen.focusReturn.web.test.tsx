/**
 * @jest-environment jsdom
 */

// #3699: «К подборке мест» исчезает вместе с фокусом при выходе из подробностей.
// Экран возвращает фокус на «Подробнее о месте» того же места, а если карточки
// в подборке нет — на заголовок подборки. Проверка идёт в DOM react-native-web:
// фокус — свойство документа, а не дерева компонентов.
import type React from 'react'
import type { Root } from 'react-dom/client'

let act: typeof import('react').act
let createElement: typeof import('react').createElement
let waitFor: typeof import('@testing-library/dom').waitFor
let createRoot: typeof import('react-dom/client').createRoot
let QueryClient: typeof import('@tanstack/react-query').QueryClient
let QueryClientProvider: typeof import('@tanstack/react-query').QueryClientProvider
let Screen: React.ComponentType
let mockParams: Record<string, string> = {}
const mockFetchRequest = jest.fn()
const mockFetchRequests = jest.fn()

const makeRequest = (id: string, name: string, region: string) => ({
  id,
  status: 'open',
  placeId: null,
  name,
  address: name,
  countryId: 3,
  region,
  categoryId: 33,
  categoryName: 'Музей',
  lat: 52.55,
  lng: 31.2,
  prompt: 'Что запомнилось?',
  description: 'История места.',
  preview: null,
  publicTravelUrl: null,
})
const vetka = makeRequest('11111111-1111-4111-8111-111111111111', 'Ветковский музей', 'gomel')
const neighbour = makeRequest('22222222-2222-4222-8222-222222222222', 'Гомельский дворец', 'gomel')
const brest = makeRequest('33333333-3333-4333-8333-333333333333', 'Брестская крепость', 'brest')

jest.mock('expo-router', () => ({
  useLocalSearchParams: () => mockParams,
  useRouter: () => ({ replace: jest.fn(), setParams: jest.fn(), push: jest.fn() }),
}))
jest.mock('@expo/vector-icons/Feather', () => () => null)
jest.mock('@/components/seo/LazyInstantSEO', () => () => null)
jest.mock('@/components/ui/ImageCardMedia', () => () => null)
jest.mock('@/i18n/LocaleProvider', () => ({
  ...jest.requireActual('@/i18n/LocaleProvider'),
  useLocale: () => ({ locale: 'ru' }),
}))
jest.mock('@/api/placeRequests', () => ({
  fetchPlaceRequest: mockFetchRequest,
  fetchPlaceRequests: mockFetchRequests,
}))

beforeAll(() => {
  jest.resetModules()
  jest.doMock('react-native', () => jest.requireActual('react-native-web'))
  ;({ act, createElement } = require('react'))
  ;({ waitFor } = require('@testing-library/dom'))
  ;({ createRoot } = require('react-dom/client'))
  ;({ QueryClient, QueryClientProvider } = require('@tanstack/react-query'))
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  Screen = require('@/components/places/PlaceRequestsScreen').default
})

let container: HTMLDivElement
let root: Root
let client: InstanceType<typeof QueryClient>
const renderScreen = () => act(async () => {
  root.render(createElement(QueryClientProvider, { client }, createElement(Screen)))
})
const readMore = (id: string) => container.querySelector<HTMLElement>(`[data-testid="place-request-read-more-${id}"]`)
const backButton = () => [...container.querySelectorAll<HTMLElement>('[role="button"]')]
  .find((node) => node.textContent === 'К подборке мест') ?? null

beforeEach(() => {
  jest.clearAllMocks()
  client = new QueryClient({ defaultOptions: { queries: { gcTime: Infinity, retry: false } } })
  mockFetchRequests.mockResolvedValue([vetka, neighbour, brest])
  mockFetchRequest.mockImplementation(async (id: string) => [vetka, neighbour, brest].find((item) => item.id === id))
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(async () => {
  await act(async () => { root.unmount() })
  container.remove()
  client.clear()
})

const openDetailAndGoBack = async (listParams: Record<string, string>) => {
  mockParams = { source: 'web', region: 'gomel', request: vetka.id }
  await renderScreen()
  await waitFor(() => expect(backButton()).not.toBeNull())
  backButton()!.focus()
  expect(document.activeElement).toBe(backButton())
  mockParams = listParams
  await renderScreen()
}

it('returns focus to «Подробнее о месте» of the place that was open', async () => {
  await openDetailAndGoBack({ source: 'web', region: 'gomel' })
  await waitFor(() => expect(readMore(vetka.id)).not.toBeNull())
  await waitFor(() => expect(document.activeElement).toBe(readMore(vetka.id)))
})

it('opens the list from a focus link and brings that card into view (#4160)', async () => {
  const scroll = jest.fn()
  const original = HTMLElement.prototype.scrollIntoView
  HTMLElement.prototype.scrollIntoView = scroll
  mockParams = { source: 'author_page', focus: vetka.id }
  try {
    await renderScreen()
    await waitFor(() => expect(readMore(vetka.id)).not.toBeNull())
    expect(backButton()).toBeNull()
    await waitFor(() => expect(document.activeElement).toBe(readMore(vetka.id)))
    expect(scroll).toHaveBeenCalled()
  } finally {
    HTMLElement.prototype.scrollIntoView = original
  }
})

it('falls back to the collection heading when the place is not in the restored list', async () => {
  await openDetailAndGoBack({ source: 'web', region: 'brest' })
  await waitFor(() => expect(readMore(brest.id)).not.toBeNull())
  expect(readMore(vetka.id)).toBeNull()
  await waitFor(() => expect(document.activeElement?.textContent).toBe('Места, о которых мы ищем истории'))
  expect(document.activeElement?.getAttribute('role')).toBe('heading')
})

it('does not move focus the person already placed elsewhere', async () => {
  const elsewhere = document.createElement('input')
  document.body.appendChild(elsewhere)
  try {
    mockParams = { source: 'web', region: 'gomel', request: vetka.id }
    await renderScreen()
    await waitFor(() => expect(backButton()).not.toBeNull())
    elsewhere.focus()
    mockParams = { source: 'web', region: 'gomel' }
    await renderScreen()
    await waitFor(() => expect(readMore(vetka.id)).not.toBeNull())
    expect(document.activeElement).toBe(elsewhere)
  } finally {
    elsewhere.remove()
  }
})

it('recovers focus on the actual invitation title when its collection link disappears', async () => {
  mockParams = { source: 'author_page', region: 'gomel' }
  await renderScreen()
  await waitFor(() => expect(readMore(vetka.id)).not.toBeNull())
  readMore(vetka.id)!.focus()
  expect(document.activeElement).toBe(readMore(vetka.id))
  mockParams = { ...mockParams, request: vetka.id }
  await renderScreen()
  const heading = () => container.querySelector(`[data-testid="place-request-card-${vetka.id}"] h3`)
  await waitFor(() => expect(heading()?.textContent).toBe(vetka.name))
  await waitFor(() => expect(document.activeElement).toBe(heading()))
  expect(heading()?.getAttribute('tabindex')).toBe('-1')
})
