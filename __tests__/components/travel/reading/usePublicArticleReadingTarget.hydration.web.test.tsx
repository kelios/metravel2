/**
 * #3467: ранний уход из статьи. Клиентский переход меняет глобальный адрес, пока
 * границы статьи ещё не гидратированы, и они догидратируются уже под чужим
 * `usePathname()`. Разметка обязана совпасть с серверной, иначе React #418
 * перерисовывает документ на клиенте прямо под нажатием.
 */
import type { Travel } from '@/types/types'

let mockPathname = '/travels/zamok'
jest.mock('expo-router', () => ({
  usePathname: () => mockPathname,
  useLocalSearchParams: () => ({ param: 'zamok' }),
}))

import { act, createElement } from 'react'
import { hydrateRoot } from 'react-dom/client'
import { Platform } from 'react-native'
import { usePublicArticleReadingTarget } from '@/components/travel/reading/usePublicArticleReadingTarget'

const { renderToString } = jest.requireActual<typeof import('react-dom/server')>('react-dom/server.node')
const travel = { id: 42, slug: 'zamok', publication_status: 'published', publish: true, moderation: true } as unknown as Travel

const seen: unknown[] = []
function Article() {
  const target = usePublicArticleReadingTarget(travel)
  seen.push(target)
  return createElement('article', null,
    target ? createElement('div', { 'data-testid': 'article-reading-tools-placeholder' }) : null,
    createElement('p', null, 'Текст'))
}

const originalOS = Platform.OS
afterEach(() => { Platform.OS = originalOS })
beforeEach(() => { Platform.OS = 'web'; mockPathname = '/travels/zamok'; seen.length = 0 })

it('hydrates the server article without a recoverable error after the reader has already left', async () => {
  const container = document.createElement('div')
  container.innerHTML = renderToString(createElement(Article))
  expect(container.querySelector('[data-testid="article-reading-tools-placeholder"]')).not.toBeNull()
  const placeholder = container.querySelector('div')

  mockPathname = '/more'
  const errors: unknown[] = []
  let root!: ReturnType<typeof hydrateRoot>
  await act(async () => {
    root = hydrateRoot(container, createElement(Article), { onRecoverableError: (error) => errors.push(error) })
  })
  expect(errors).toEqual([])
  expect(container.querySelector('div')).toBe(placeholder)
  await act(async () => root.unmount())
})

it('gives consumers a new object when the reader leaves and returns, so they recheck the live address', async () => {
  const container = document.createElement('div')
  container.innerHTML = renderToString(createElement(Article))
  let root!: ReturnType<typeof hydrateRoot>
  await act(async () => { root = hydrateRoot(container, createElement(Article)) })
  const before = seen[seen.length - 1]
  mockPathname = '/more'
  await act(async () => root.render(createElement(Article)))
  const after = seen[seen.length - 1]
  expect(after).toEqual(before)
  expect(after).not.toBe(before)
  await act(async () => root.unmount())
})
