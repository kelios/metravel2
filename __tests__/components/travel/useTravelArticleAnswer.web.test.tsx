import { act, renderHook } from '@testing-library/react-native'
import { Platform } from 'react-native'

import { useTravelArticleAnswer } from '@/components/travel/details/useTravelArticleAnswer'
import type { Travel } from '@/types/types'

const bay = 'travel-answer-bay'
const river = 'travel-answer-river'
const hill = 'travel-answer-hill'
const choiceIds = [bay, river, hill]
const travel = {
  id: 1,
  description: '<div class="travel-article-answer"><ul>' +
    choiceIds.map(id => `<li><a href="#${id}">${id}</a></li>`).join('') +
    '</ul></div>' +
    choiceIds.map(id => `<h2 id="${id}">${id}</h2>`).join(''),
} as Travel

const navigateFragment = (id: string) => {
  window.history.replaceState(null, '', id ? `#${id}` : window.location.pathname)
}

function publishedHeading(id: string, top: number, innerOffset: number) {
  const owner = document.createElement('div')
  owner.dataset.testid = 'travel-details-scroll'
  owner.scrollTop = innerOffset
  Object.defineProperties(owner, {
    // RN Web adds its own scrollTo with React Native coordinates to the host.
    scrollTo: { value: jest.fn(({ y = 0 }: { y?: number }) => { owner.scrollTop = y }) },
    scrollHeight: { value: 17_000 },
    clientHeight: { value: 790 },
  })
  owner.getBoundingClientRect = () => ({ top: 54, bottom: 844 } as DOMRect)

  const description = document.createElement('div')
  description.dataset.testid = 'travel-details-description'
  const heading = document.createElement('h2')
  heading.id = id
  heading.style.scrollMarginTop = '72px'
  heading.getBoundingClientRect = () => ({ top } as DOMRect)

  description.appendChild(heading)
  owner.appendChild(description)
  document.body.appendChild(owner)
  return owner
}

const scrollToNativeChoice = jest.fn()
const originalOS = Platform.OS
let queuedFrame: FrameRequestCallback | undefined

function runNextFrame() {
  const frame = queuedFrame
  queuedFrame = undefined
  frame?.(0)
}

beforeEach(() => {
  Object.defineProperty(Platform, 'OS', { configurable: true, value: 'web' })
  jest.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => {
    queuedFrame = callback
    return 1
  })
  jest.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => { queuedFrame = undefined })
  navigateFragment('')
})

afterEach(() => {
  document.querySelectorAll('[data-testid="travel-details-scroll"]').forEach(owner => owner.remove())
  Object.defineProperty(Platform, 'OS', { configurable: true, value: originalOS })
  navigateFragment('')
  queuedFrame = undefined
  jest.restoreAllMocks()
})

it('preserves the SSR body when the cold fragment already has its heading', async () => {
  const owner = publishedHeading(bay, 126, 2047)
  navigateFragment(bay)

  const { result } = await renderHook(() => useTravelArticleAnswer(travel, scrollToNativeChoice))
  expect(result.current.body?.openRevision).toBe(0)
  expect(owner.scrollTop).toBe(2047)
  expect(owner.scrollTo).not.toHaveBeenCalled()
})

it('restores a history fragment whose heading stayed offscreen at the previous inner offset', async () => {
  const owner = publishedHeading(hill, 1190, 9127)
  navigateFragment(river)
  const { result } = await renderHook(() => useTravelArticleAnswer(travel, scrollToNativeChoice))

  const previousRevision = result.current.body?.openRevision
  await act(() => {
    navigateFragment(hill)
    window.dispatchEvent(new HashChangeEvent('hashchange'))
    runNextFrame()
  })

  expect(owner.scrollTop).toBe(10191)
  expect(owner.scrollTo).not.toHaveBeenCalled()
  expect(result.current.body?.openRevision).toBe(previousRevision)
  expect(scrollToNativeChoice).not.toHaveBeenCalled()
})

it('opens a missing body for a valid fragment and leaves an aligned target at its browser position', async () => {
  const { result } = await renderHook(() => useTravelArticleAnswer(travel, scrollToNativeChoice))

  await act(() => {
    navigateFragment(river)
    window.dispatchEvent(new HashChangeEvent('hashchange'))
  })
  expect(result.current.body?.openRevision).toBe(1)

  const owner = publishedHeading(river, 126, 9127)
  await act(() => { runNextFrame() })
  expect(owner.scrollTop).toBe(9127)
  expect(owner.scrollTo).not.toHaveBeenCalled()
})

it('leaves the reader in control if they begin scrolling before history restoration completes', async () => {
  const owner = publishedHeading(hill, 1190, 9127)
  await renderHook(() => useTravelArticleAnswer(travel, scrollToNativeChoice))

  await act(() => {
    navigateFragment(hill)
    window.dispatchEvent(new HashChangeEvent('hashchange'))
    window.dispatchEvent(new Event('wheel'))
    runNextFrame()
  })

  expect(owner.scrollTop).toBe(9127)
  expect(owner.scrollTo).not.toHaveBeenCalled()
})

it('does not retry a target already at the bottom of its scroll container', async () => {
  const owner = publishedHeading(hill, 450, 16_210)
  await renderHook(() => useTravelArticleAnswer(travel, scrollToNativeChoice))

  await act(() => {
    navigateFragment(hill)
    window.dispatchEvent(new HashChangeEvent('hashchange'))
    runNextFrame()
  })

  expect(owner.scrollTop).toBe(16_210)
  expect(owner.scrollTo).not.toHaveBeenCalled()
  expect(queuedFrame).toBeUndefined()
})
