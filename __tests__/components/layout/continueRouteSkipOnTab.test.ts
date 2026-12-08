import { continueRouteSkipOnTab } from '@/components/layout/continueRouteSkipOnTab'

const originalPath = window.location.pathname
let boundary: HTMLDivElement
let anchor: HTMLDivElement
let outside: HTMLButtonElement
let cancel: (() => void) | null

beforeEach(() => {
  window.history.replaceState(null, '', '/search')
  boundary = document.createElement('div')
  boundary.dataset.screenBoundary = 'active'
  anchor = document.createElement('div')
  anchor.id = 'route-main-content'
  anchor.tabIndex = -1
  outside = document.createElement('button')
  boundary.append(anchor)
  document.body.append(boundary, outside)
  anchor.focus()
  cancel = continueRouteSkipOnTab(anchor)
})

afterEach(() => {
  cancel?.()
  boundary.remove()
  outside.remove()
  window.history.replaceState(null, '', originalPath)
})

const press = (key = 'Tab', shiftKey = false) => {
  const event = new KeyboardEvent('keydown', { key, shiftKey, bubbles: true, cancelable: true })
  document.activeElement?.dispatchEvent(event)
  return event.defaultPrevented
}
const addSearch = (parent = boundary) => {
  const search = document.createElement('input')
  search.setAttribute('role', 'searchbox')
  search.style.visibility = 'visible'
  search.getClientRects = () => [{ width: 40 }] as unknown as DOMRectList
  parent.append(search)
  return search
}

// Allow Metro/Jest's dynamic import and its continuation to finish without
// moving user-facing time or weakening the synchronous key capture assertions.
const flushImport = async () => {
  for (let turn = 0; turn < 10; turn += 1) await Promise.resolve()
}

it('moves one explicit forward Tab to the real active search rather than a background screen', async () => {
  const inactive = document.createElement('div')
  inactive.setAttribute('inert', '')
  boundary.append(inactive)
  addSearch(inactive)
  const search = addSearch()
  expect(press()).toBe(true)
  await flushImport()
  expect(document.activeElement).toBe(search)
  expect(press()).toBe(false)
})

it('only hands focus to a late control after an explicit forward Tab', async () => {
  const search = addSearch()
  await Promise.resolve()
  expect(document.activeElement).toBe(anchor)
  search.remove()
  expect(press()).toBe(true)
  await flushImport()
  expect(document.activeElement).toBe(anchor)
  const laterSearch = addSearch()
  await Promise.resolve()
  expect(document.activeElement).toBe(laterSearch)
})

it.each(['next key', 'reverse Tab', 'pointer', 'different focus', 'Back', 'SPA route change'])(
  'does not steal focus after %s',
  async (action) => {
    if (action === 'reverse Tab') expect(press('Tab', true)).toBe(false)
    else {
      expect(press()).toBe(true)
      if (action === 'next key') expect(press()).toBe(false)
      if (action === 'pointer') outside.dispatchEvent(new Event('pointerdown', { bubbles: true }))
      if (action === 'different focus') outside.focus()
      if (action === 'Back') window.dispatchEvent(new PopStateEvent('popstate'))
      if (action === 'SPA route change') window.history.replaceState(null, '', '/places')
    }
    const previous = document.activeElement
    addSearch()
    await flushImport()
    expect(document.activeElement).toBe(previous)
  },
)

it('stops waiting when the route has not loaded within the bounded handoff', async () => {
  jest.useFakeTimers()
  try {
    expect(press()).toBe(true)
    jest.advanceTimersByTime(1200)
    addSearch()
    await flushImport()
    expect(document.activeElement).toBe(anchor)
    expect(press()).toBe(false)
  } finally {
    jest.useRealTimers()
  }
})

it('releases the next key immediately if the deferred module fails to load', async () => {
  cancel?.()
  jest.doMock('@/components/layout/routeSkipTarget', () => { throw new Error('test chunk blocked') })
  try {
    await jest.isolateModulesAsync(async () => {
      const fixture = await import('@/components/layout/continueRouteSkipOnTab')
      cancel = fixture.continueRouteSkipOnTab(anchor)
      expect(press()).toBe(true)
      await flushImport()
      expect(document.activeElement).toBe(anchor)
      const search = addSearch()
      expect(press()).toBe(false)
      expect(document.activeElement).not.toBe(search)
    })
  } finally {
    jest.dontMock('@/components/layout/routeSkipTarget')
  }
})
