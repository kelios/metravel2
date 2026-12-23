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

const navigateFragment = (id: string, state: unknown = null) => {
  window.history.replaceState(state, '', id ? `#${id}` : window.location.pathname)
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

function appendAnswerLink(owner: HTMLElement, id: string, top: number) {
  const answer = document.createElement('div')
  answer.dataset.testid = 'travel-article-answer'
  const link = document.createElement('a')
  link.href = `#${id}`
  link.getBoundingClientRect = () => ({ top, bottom: top + 44 } as DOMRect)
  answer.appendChild(link)
  owner.appendChild(answer)
  return link
}

function traverseFragment(id: string, { state = null, oldURL = window.location.href }: {
  state?: unknown
  oldURL?: string
} = {}) {
  navigateFragment(id, state)
  window.dispatchEvent(new HashChangeEvent('hashchange', { oldURL, newURL: window.location.href }))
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

it('returns from a choice fragment to its offscreen quick-answer link in the inner ScrollView', async () => {
  const owner = publishedHeading(hill, 126, 8609)
  appendAnswerLink(owner, hill, -7570)
  navigateFragment(hill)
  const { result } = await renderHook(() => useTravelArticleAnswer(travel, scrollToNativeChoice))

  await act(() => {
    traverseFragment('')
    runNextFrame()
  })

  expect(owner.scrollTop).toBe(612)
  expect(owner.scrollTo).not.toHaveBeenCalled()
  expect(result.current.body?.openRevision).toBe(0)
})

it.each(['', river])('restores the reading position on Back to %s and the heading on Forward', async sourceFragment => {
  const owner = publishedHeading(hill, 126, 407)
  const heading = document.getElementById(hill)!
  heading.getBoundingClientRect = () => ({ top: 8735 - owner.scrollTop } as DOMRect)
  if (sourceFragment) {
    const sourceHeading = document.createElement('h2')
    sourceHeading.id = sourceFragment
    sourceHeading.getBoundingClientRect = () => ({ top: 6801 - owner.scrollTop } as DOMRect)
    heading.parentElement?.appendChild(sourceHeading)
  }
  const link = appendAnswerLink(owner, hill, 228)
  link.getBoundingClientRect = () => ({ top: 635 - owner.scrollTop, bottom: 679 - owner.scrollTop } as DOMRect)
  const sourceState = { id: 'existing-router-entry' }
  const hillState = { id: 'hill-entry' }
  navigateFragment(sourceFragment, sourceState)
  const { result } = await renderHook(() => useTravelArticleAnswer(travel, scrollToNativeChoice))

  result.current.onChoice(hill, link)
  expect(window.history.state).toEqual(sourceState)
  await act(() => {
    traverseFragment(hill)
    // Expo assigns the ID after the browser creates the fragment entry.
    navigateFragment(hill, hillState)
    runNextFrame()
  })
  expect(owner.scrollTop).toBe(8609)

  await act(() => {
    traverseFragment(sourceFragment, { state: sourceState })
    runNextFrame()
  })
  expect(owner.scrollTop).toBe(407)

  await act(() => {
    traverseFragment(hill, { state: hillState })
    runNextFrame()
  })
  expect(owner.scrollTop).toBe(8609)
  expect(result.current.body?.openRevision).toBe(0)
})

it('distinguishes same-URL history entries after two quick-answer clicks', async () => {
  const owner = publishedHeading(hill, 126, 407)
  const hillHeading = document.getElementById(hill)!
  hillHeading.getBoundingClientRect = () => ({ top: 8735 - owner.scrollTop } as DOMRect)
  const riverHeading = document.createElement('h2')
  riverHeading.id = river
  riverHeading.style.scrollMarginTop = '72px'
  riverHeading.getBoundingClientRect = () => ({ top: 6801 - owner.scrollTop } as DOMRect)
  hillHeading.parentElement?.appendChild(riverHeading)
  const hillLink = appendAnswerLink(owner, hill, 228)
  hillLink.getBoundingClientRect = () => ({ top: 635 - owner.scrollTop, bottom: 679 - owner.scrollTop } as DOMRect)
  const riverLink = appendAnswerLink(owner, river, 230)
  riverLink.getBoundingClientRect = () => ({ top: 700 - owner.scrollTop, bottom: 744 - owner.scrollTop } as DOMRect)
  const firstRiverState = { id: 'first-river' }
  const hillState = { id: 'hill' }
  const secondRiverState = { id: 'second-river' }
  navigateFragment(river, firstRiverState)
  const { result } = await renderHook(() => useTravelArticleAnswer(travel, scrollToNativeChoice))

  result.current.onChoice(hill, hillLink)
  await act(() => { traverseFragment(hill, { state: hillState }); runNextFrame() })
  expect(owner.scrollTop).toBe(8609)

  owner.scrollTop = 470
  result.current.onChoice(river, riverLink)
  await act(() => { traverseFragment(river, { state: secondRiverState }); runNextFrame() })
  expect(owner.scrollTop).toBe(6675)

  await act(() => { traverseFragment(hill, { state: hillState }); runNextFrame() })
  expect(owner.scrollTop).toBe(470)
  await act(() => { traverseFragment(river, { state: firstRiverState }); runNextFrame() })
  expect(owner.scrollTop).toBe(407)

  await act(() => { traverseFragment(hill, { state: hillState }); runNextFrame() })
  expect(owner.scrollTop).toBe(8609)
  await act(() => { traverseFragment(river, { state: secondRiverState }); runNextFrame() })
  expect(owner.scrollTop).toBe(6675)
})

it('keeps the browser-restored offset if the quick-answer link is already visible', async () => {
  const owner = publishedHeading(hill, 1860, 407)
  appendAnswerLink(owner, hill, 228)
  navigateFragment(hill)
  await renderHook(() => useTravelArticleAnswer(travel, scrollToNativeChoice))

  await act(() => {
    traverseFragment('')
    runNextFrame()
  })

  expect(owner.scrollTop).toBe(407)
})

it.each([
  '/#description',
  `/different-article#${hill}`,
  `/?different=1#${hill}`,
])('does not restore the answer list on a hashless transition from %s', async previousPath => {
  const owner = publishedHeading(hill, 126, 8609)
  appendAnswerLink(owner, hill, -7570)
  await renderHook(() => useTravelArticleAnswer(travel, scrollToNativeChoice))

  await act(() => {
    traverseFragment('', { oldURL: new URL(previousPath, window.location.href).href })
  })

  expect(queuedFrame).toBeUndefined()
  expect(owner.scrollTop).toBe(8609)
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

it('uses the same fragment restoration for authored city navigation while keeping the facts answer', async () => {
  const ids = ['wroclaw-2026','katowice-2026','krakow-2026','warszawa-2026','gdansk-2026','poznan-2026','other-cities-2026']
  const source = {id:816,description:'<div class="travel-article-answer"><p>Выбрать город</p><p>Проверено 17 декабря 2026.</p><ul>'+ids.map(id=>`<li><a href="#${id}">${id}</a></li>`).join('')+'</ul></div><div class="travel-article-answer"><table><tbody><tr><th>One</th><td>A</td></tr><tr><th>Two</th><td>B</td></tr></tbody></table></div>'+ids.map(id=>`<h3 id="${id}">${id}</h3>`).join('')} as Travel
  const owner=publishedHeading(ids[2],1000,0)
  const {result}=await renderHook(()=>useTravelArticleAnswer(source,scrollToNativeChoice))
  expect(result.current.answer?.kind).toBe('facts')
  expect(result.current.cityNavigation?.choices.map(x=>x.id)).toEqual(ids)
  expect(result.current.body?.html).not.toContain('Выбрать город')
  await act(()=>{navigateFragment(ids[2]);window.dispatchEvent(new HashChangeEvent('hashchange'));runNextFrame()})
  expect(owner.scrollTop).toBeGreaterThan(0)
})

it('leaves Back to a body link that marked the history entry with its own departure (#4448)', async () => {
  const owner = publishedHeading(hill, 126, 8609)
  appendAnswerLink(owner, hill, -7570)
  navigateFragment(hill)
  await renderHook(() => useTravelArticleAnswer(travel, scrollToNativeChoice))

  await act(() => {
    traverseFragment('', { state: { articleReturn: { to: window.location.href, part: 0, link: 4, top: 300, at: 1 } } })
    runNextFrame()
  })

  expect(owner.scrollTop).toBe(8609)
  expect(queuedFrame).toBeUndefined()
})
