import { TextEncoder } from 'node:util'
import type { Root } from 'react-dom/client'
import type { QuestReview } from '@/api/quests'

let react: typeof import('react')
let createRoot: typeof import('react-dom/client').createRoot
let Reviews: typeof import('@/components/quests/QuestReviewsModal').default
let mockReviews: QuestReview[]

beforeAll(() => {
  jest.resetModules()
  jest.doMock('react-native', () => jest.requireActual('react-native-web'))
  jest.doMock('@expo/vector-icons/Feather', () => () => null)
  jest.doMock('@/components/ui/ImageCardMedia', () => () => null)
  jest.doMock('@/components/layout/UserAvatar', () => () => null)
  jest.doMock('@/components/safety/ContentSafetyActions', () => () => null)
  jest.doMock('@/components/safety/HiddenContentGate', () => ({ children }: { children: unknown }) => children)
  jest.doMock('@/components/quests/QuestModalSheet', () => ({ title, children }: { title: string; children: unknown }) =>
    react.createElement('section', {}, react.createElement('h2', {}, title), children as never))
  jest.doMock('@/hooks/useQuestsApi', () => ({ useQuestReviews: () => ({ data: mockReviews }) }))
  jest.doMock('@/hooks/useTheme', () => ({ useThemedColors: () => new Proxy({}, { get: () => '#111' }) }))
  react = require('react')
  ;({ createRoot } = require('react-dom/client'))
  Reviews = require('@/components/quests/QuestReviewsModal').default
})

it('writes lang on the checked body only and removes it immediately when the body changes', async () => {
  const liked = 'а'.repeat(305)
  const edited = 'б' + liked.slice(1)
  const unknown = 'Super! / Отлично'
  const original: QuestReview = { id: 25, liked, disliked: unknown, authorId: null, authorName: null,
    authorAvatar: null, createdAt: '2026-10-31T16:30:59.747663Z', photos: [], rating: 5 }
  mockReviews = [original, { ...original, id: 26, liked: unknown, disliked: '' }]
  const acceptedDigest = '998fb8f3eb180b1198d71bcdccb3ffa8ab2281e1ec4f00f1e64b21fe517cc5e2'
  const digest = jest.fn(async (_algorithm: string, encoded: Uint8Array) =>
    (encoded[1] === 176 ? Uint8Array.from(Buffer.from(acceptedDigest, 'hex')) : new Uint8Array(32)).buffer)
  const originalSubtle = Object.getOwnPropertyDescriptor(globalThis.crypto, 'subtle')
  const originalEncoding = Object.getOwnPropertyDescriptor(globalThis, 'TextEncoder')
  Object.defineProperty(globalThis.crypto, 'subtle', { configurable: true, value: { digest } })
  Object.defineProperty(globalThis, 'TextEncoder', { configurable: true, value: TextEncoder })
  const container = document.body.appendChild(document.createElement('div'))
  container.lang = 'en'
  const root: Root = createRoot(container)
  const findText = (text: string) => [...container.querySelectorAll('div, span')].filter(el => el.textContent === text && !el.children.length)
  const render = () => root.render(react.createElement(Reviews, { questId: 'krakow-black-ladies', visible: true, onClose: () => {} }))
  try {
    await react.act(async () => render())
    expect(digest).toHaveBeenCalledWith('SHA-256', new TextEncoder().encode(liked))
    expect(findText(liked)[0]?.getAttribute('lang')).toBe('ru')
    expect(container.querySelector('h2')?.closest('[lang]')).toBe(container)
    expect(findText(unknown)).toHaveLength(2)
    expect(findText(unknown).every(el => el.closest('[lang]') === container)).toBe(true)

    mockReviews = [{ ...original, liked: edited }]
    await react.act(async () => render())
    expect(findText(edited)[0]?.closest('[lang]')).toBe(container)
    expect(container.querySelector('[lang="ru"]')).toBeNull()
  } finally {
    await react.act(async () => root.unmount())
    container.remove()
    if (originalSubtle) Object.defineProperty(globalThis.crypto, 'subtle', originalSubtle)
    else Reflect.deleteProperty(globalThis.crypto, 'subtle')
    if (originalEncoding) Object.defineProperty(globalThis, 'TextEncoder', originalEncoding)
    else Reflect.deleteProperty(globalThis, 'TextEncoder')
  }
})
