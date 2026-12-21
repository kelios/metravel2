let createElement: typeof import('react').createElement
let Suspense: typeof import('react').Suspense
let lazy: typeof import('react').lazy
let useEffect: typeof import('react').useEffect
let act: typeof import('react').act
let renderToString: typeof import('react-dom/server').renderToString
let hydrateRoot: typeof import('react-dom/client').hydrateRoot
let Boundary: typeof import('@/components/travel/details/sections/TravelArticleEndHydrationBoundary').default

beforeAll(() => {
  jest.resetModules()
  jest.doMock('react-native', () => jest.requireActual('react-native-web'))
  ;({ createElement, Suspense, lazy, useEffect, act } = require('react'))
  ;({ renderToString } = require('react-dom/server.node'))
  ;({ hydrateRoot } = require('react-dom/client'))
  Boundary = require('@/components/travel/details/sections/TravelArticleEndHydrationBoundary').default
})

type Props = { title: string; onHydrated?: () => void }

it('pins each completed article-end boundary until its own real lazy child commits', async () => {
  const renders = { panel: [] as string[], cta: [] as string[] }
  function Panel({ title, onHydrated }: Props) {
    renders.panel.push(title)
    useEffect(() => { onHydrated?.() }, [onHydrated])
    return createElement('section', { id: 'travel-in-trip' }, title)
  }
  function CTA({ title, onHydrated }: Props) {
    renders.cta.push(title)
    useEffect(() => { onHydrated?.() }, [onHydrated])
    return createElement('a', { href: '/login', id: 'save-trip' }, title)
  }
  let releasePanel!: (v: { default: typeof Panel }) => void
  let releaseCTA!: (v: { default: typeof CTA }) => void
  const panelImport = new Promise<{ default: typeof Panel }>(r => { releasePanel = r })
  const ctaImport = new Promise<{ default: typeof CTA }>(r => { releaseCTA = r })
  const LazyPanel = lazy(() => panelImport)
  const LazyCTA = lazy(() => ctaImport)
  const server = createElement('main', null,
    createElement(Suspense, { fallback: null }, createElement(Panel, { title: 'initial panel' })),
    createElement(Suspense, { fallback: null }, createElement(CTA, { title: 'initial cta' })))
  const page = (title: string, showPanel = true, showCTA = true) => createElement('main', null,
    showPanel ? createElement(Boundary, { key: 'panel:682', component: LazyPanel, props: { title: `${title} panel` } }) : null,
    showCTA ? createElement(Boundary, { key: 'cta:682', component: LazyCTA, props: { title: `${title} cta` } }) : null)
  const host = document.createElement('div')
  host.innerHTML = renderToString(server)
  document.body.appendChild(host)
  const panel = host.querySelector('#travel-in-trip')
  const cta = host.querySelector('#save-trip')
  const errors: unknown[] = []
  let root: ReturnType<typeof hydrateRoot> | undefined
  try {
    await act(async () => { root = hydrateRoot(host, page('initial'), { onRecoverableError: e => errors.push(e) }) })
    await act(async () => { root!.render(page('intermediate')) })
    await act(async () => { root!.render(page('latest')) })
    expect(host.querySelector('#travel-in-trip')).toBe(panel)
    expect(host.querySelector('#save-trip')).toBe(cta)
    renders.panel.length = 0; renders.cta.length = 0
    await act(async () => { releasePanel({ default: Panel }); await panelImport })
    expect(renders.panel[0]).toBe('initial panel')
    expect(renders.panel.at(-1)).toBe('latest panel')
    expect(host.querySelector('#travel-in-trip')).toBe(panel)
    expect(host.querySelector('#save-trip')).toBe(cta)
    expect(renders.cta).toEqual([])
    await act(async () => { releaseCTA({ default: CTA }); await ctaImport })
    expect(renders.cta[0]).toBe('initial cta')
    expect(renders.cta.at(-1)).toBe('latest cta')
    expect(host.querySelector('#save-trip')).toBe(cta)
    expect(errors).toEqual([])
    // Authority is immediate: conditional ownership (unavailable panel or
    // authenticated guest CTA) is deliberately outside this latch.
    await act(async () => { root!.render(page('latest', false, false)) })
    expect(host.querySelector('#travel-in-trip')).toBeNull()
    expect(host.querySelector('#save-trip')).toBeNull()
  } finally {
    await act(async () => { releasePanel({ default: Panel }); releaseCTA({ default: CTA }); root?.unmount() })
    host.remove()
  }
})
