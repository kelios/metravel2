import { bindArticleTabFocusVisibility } from '@/components/travel/details/articleTabFocusVisibility'

const frame = () => new Promise(resolve => requestAnimationFrame(resolve))
const box = (top: number, height: number, width: number) => ({
  top, bottom: top + height, left: 0, right: width, width, height,
}) as DOMRect

function fixture(width: number, targetTop: number, targetHeight: number) {
  const header = document.createElement('header')
  header.dataset.testid = 'main-header'
  header.getBoundingClientRect = () => box(0, 54, width)
  const owner = document.createElement('div')
  owner.dataset.testid = 'travel-details-scroll'
  owner.getBoundingClientRect = () => box(54, 790, width)
  owner.scrollTop = 1000
  const rail = document.createElement('nav')
  rail.dataset.travelQuickJumps = 'true'
  rail.style.position = 'sticky'
  rail.getBoundingClientRect = () => box(54, 53, width - 12)
  const button = document.createElement('button')
  rail.append(button)
  const prior = document.createElement('a')
  prior.href = '/travels/similar'
  prior.style.pointerEvents = 'none' // real card's semantic keyboard layer, not a pointer target
  prior.getBoundingClientRect = () => box(targetTop + 1000 - owner.scrollTop, targetHeight, width - 14)
  const heading = document.createElement('h2')
  heading.tabIndex = -1
  const login = document.createElement('button')
  login.getBoundingClientRect = () => box(190, 44, width)
  owner.append(rail, prior, heading, login)
  document.body.append(header, owner)
  let bound: HTMLElement | null = owner
  const cleanup = bindArticleTabFocusVisibility(() => bound)
  const tab = (from: HTMLElement, to: HTMLElement, shiftKey = false) => {
    from.focus()
    from.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', shiftKey, bubbles: true }))
    to.focus()
  }
  return { owner, rail, button, prior, heading, login, cleanup, tab, replaceOwner: () => { bound = null } }
}
afterEach(() => { document.body.innerHTML = '' })

it.each([[320, 53.515625, 360], [390, 53.828125, 422]])(
  'reveals the preceding focused card below the measured pinned rail at %ipx without changing focus order',
  async (width, top, height) => {
    const f = fixture(width, top, height)
    try {
      f.heading.focus()
      f.tab(f.heading, f.login)
      await frame()
      expect(f.owner.scrollTop).toBe(1000)
      f.tab(f.login, f.prior, true)
      await frame()
      expect(document.activeElement).toBe(f.prior)
      expect(f.prior.getBoundingClientRect().top).toBeGreaterThanOrEqual(109)
      expect(f.owner.scrollTop).toBe(1000 - Math.ceil(109 - top))
      expect(f.prior.style.pointerEvents).toBe('none')
      expect(f.heading.tabIndex).toBe(-1)
    } finally { f.cleanup() }
  },
)

it('does not reposition pointer/programmatic focus, sticky controls, changed focus or an unmounted owner', async () => {
  const f = fixture(390, 53.828125, 422)
  try {
    f.prior.focus()
    await frame()
    expect(f.owner.scrollTop).toBe(1000)
    f.tab(f.login, f.button, true)
    await frame()
    expect(f.owner.scrollTop).toBe(1000)
    f.tab(f.login, f.prior, true)
    f.login.focus()
    await frame()
    expect(f.owner.scrollTop).toBe(1000)
    f.tab(f.login, f.prior, true)
    f.owner.remove()
    await frame()
    expect(f.owner.scrollTop).toBe(1000)
  } finally { f.cleanup() }
})


it('does not correct focus from prevented Tab, including a downstream custom focus move', async () => {
  const f = fixture(390, 53.828125, 422)
  try {
    f.login.focus()
    const before = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true })
    before.preventDefault()
    f.login.dispatchEvent(before)
    f.prior.focus()
    await frame()
    expect(f.owner.scrollTop).toBe(1000)
    f.login.focus()
    f.login.addEventListener('keydown', event => { event.preventDefault(); f.prior.focus() }, { once: true })
    f.login.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }))
    await frame()
    expect(document.activeElement).toBe(f.prior)
    expect(f.owner.scrollTop).toBe(1000)
  } finally { f.cleanup() }
})

it('uses only the exact owner even when the target itself can scroll', async () => {
  const f = fixture(390, 53.828125, 422)
  try {
    f.prior.style.overflowY = 'auto'
    f.prior.scrollTop = 500
    f.tab(f.login, f.prior, true)
    await frame()
    expect(f.owner.scrollTop).toBe(1000 - Math.ceil(109 - 53.828125))
    expect(f.prior.scrollTop).toBe(500)
  } finally { f.cleanup() }
})

it.each(['hidden', 'visibility', 'inert', 'placeholder', 'not-sticky', 'unpinned', 'disjoint'])(
  'does not move the reader for a %s rail', async mode => {
    const f = fixture(390, 53.828125, 422)
    try {
      if (mode === 'hidden') f.rail.hidden = true
      if (mode === 'visibility') f.rail.style.visibility = 'hidden'
      if (mode === 'inert') f.rail.setAttribute('inert', '')
      if (mode === 'placeholder') f.rail.dataset.travelQuickJumpsPlaceholder = 'true'
      if (mode === 'not-sticky') f.rail.style.position = 'relative'
      if (mode === 'unpinned') f.rail.getBoundingClientRect = () => box(200, 53, 378)
      if (mode === 'disjoint') f.rail.getBoundingClientRect = () => ({
        ...box(54, 53, 20), left: 400, right: 420,
      }) as DOMRect
      f.tab(f.login, f.prior, true)
      await frame()
      expect(f.owner.scrollTop).toBe(1000)
    } finally { f.cleanup() }
  },
)

it.each(['route', 'owner', 'wheel', 'cleanup'])('cancels correction on intervening %s', async mode => {
  const f = fixture(390, 53.828125, 422)
  const href = window.location.href
  try {
    f.tab(f.login, f.prior, true)
    if (mode === 'route') window.history.replaceState(null, '', '/travels/other')
    if (mode === 'owner') f.replaceOwner()
    if (mode === 'wheel') window.dispatchEvent(new WheelEvent('wheel'))
    if (mode === 'cleanup') f.cleanup()
    await frame()
    expect(f.owner.scrollTop).toBe(1000)
  } finally { f.cleanup(); window.history.replaceState(null, '', href) }
})
