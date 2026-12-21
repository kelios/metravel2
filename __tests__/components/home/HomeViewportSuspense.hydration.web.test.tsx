import type React from 'react'

let createElement: typeof import('react').createElement
let act: typeof import('react').act
let hydrateRoot: typeof import('react-dom/client').hydrateRoot
let renderToString: typeof import('react-dom/server').renderToString
let Suspense: typeof React.Suspense
let useHomeViewport: typeof import('@/components/home/useHomeViewport').useHomeViewport

beforeAll(() => {
  jest.resetModules()
  jest.doMock('react-native', () => ({
    ...jest.requireActual('react-native-web'),
    useWindowDimensions: () => ({ width: 1280, height: 900 }),
  }))
  const react = require('react')
  ;({ createElement, act, Suspense } = react)
  ;({ renderToString } = require('react-dom/server.node'))
  ;({ hydrateRoot } = require('react-dom/client'))
  ;({ useHomeViewport } = require('@/components/home/useHomeViewport'))
})

it('preserves server-visible home section rather than showing fallback during viewport hydration', async () => {
  let clientPending = false
  let resolve!: () => void
  const chunk = new Promise<void>(r => { resolve = r })
  const Section = ({ width }: { width: number }) => {
    if (clientPending) throw chunk
    return createElement('div', { 'data-testid': 'ready-section' }, `Ready ${width}`)
  }
  const Parent = () => {
    const { width } = useHomeViewport()
    return createElement(Suspense, {
      fallback: createElement('div', { 'data-testid': 'home-fallback' }),
    }, createElement(Section, { width }))
  }
  const container = document.createElement('div')
  container.innerHTML = renderToString(createElement(Parent))
  document.body.appendChild(container)
  expect(container.textContent).toBe('Ready 0')
  clientPending = true
  let root!: ReturnType<typeof hydrateRoot>
  try {
    await act(async () => { root = hydrateRoot(container, createElement(Parent)) })
    expect(container.querySelector('[data-testid="ready-section"]')).not.toBeNull()
    expect(container.querySelector('[data-testid="home-fallback"]')).toBeNull()
    await act(async () => { clientPending = false; resolve(); await chunk })
    expect(container.textContent).toBe('Ready 1280')
  } finally {
    if (root) await act(async () => root.unmount())
    container.remove()
  }
})
