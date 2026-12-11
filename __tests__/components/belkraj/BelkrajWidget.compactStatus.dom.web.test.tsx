/** @jest-environment jsdom */
import React, { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import BelkrajWidget from '@/components/belkraj/BelkrajWidget.tsx'
import { BELKRAJ_ORIGIN } from '@/components/belkraj/belkrajWidgetUrl'

jest.mock('@/components/belkraj/belkrajAvailability', () => ({
  ...jest.requireActual('@/components/belkraj/belkrajAvailability'),
  canRenderBelkrajWidget: () => true,
}))
jest.mock('@/hooks/useResponsive', () => ({ useResponsiveWidth: () => 390 }))

const MINSK = [{ id: 1, address: 'Минск', coord: '53.9,27.56' }]
const KRAKOW = [{ id: 2, address: 'Краков', coord: '50.05,19.94' }]
const renderStatus = (status: 'pending' | 'unavailable') => <div role="status">{status}</div>

let mount: HTMLDivElement
let root: Root
let reveal: () => void
const originalObserver = globalThis.IntersectionObserver

beforeEach(() => {
  jest.useFakeTimers()
  globalThis.IntersectionObserver = class {
    constructor(callback: IntersectionObserverCallback) {
      reveal = () => callback([{ isIntersecting: true } as IntersectionObserverEntry], this as unknown as IntersectionObserver)
    }
    observe() {}
    disconnect() {}
  } as unknown as typeof IntersectionObserver
  mount = document.createElement('div')
  document.body.append(mount)
  root = createRoot(mount)
})

afterEach(() => {
  act(() => root.unmount())
  mount.remove()
  globalThis.IntersectionObserver = originalObserver
  jest.useRealTimers()
})

const readFrame = () => mount.querySelector('iframe')!
const readStatus = () => mount.querySelector('[role="status"]')?.textContent

const reportHeight = (
  frame: HTMLIFrameElement,
  height: number,
  { origin = BELKRAJ_ORIGIN, source = frame.contentWindow } = {},
) => {
  const widgetId = new URL(frame.src).searchParams.get('widgetId')
  act(() => {
    window.dispatchEvent(new MessageEvent('message', {
      origin,
      source,
      data: { service: 'tripvenue', widgetId, event: 'setHeight', payload: { height } },
    }))
  })
}

it('keeps the preview height while exposing the complete frame in a named scroll region', () => {
  act(() => root.render(<BelkrajWidget points={MINSK} countryCode="BY" renderStatus={renderStatus} />))
  expect(readFrame()).toBeNull()
  expect(readStatus()).toBe('pending')
  act(reveal)
  const frame = readFrame()
  expect(frame.style.visibility).toBe('hidden')
  expect(frame.tabIndex).toBe(-1)
  const slot = frame.parentElement!
  expect(slot.style.height).toBe('100%')
  expect(slot.style.overflowY).toBe('hidden')
  expect(slot.hasAttribute('tabindex')).toBe(false)

  act(() => {
    frame.dispatchEvent(new Event('load'))
    jest.advanceTimersByTime(3_500)
  })
  reportHeight(frame, 900, { origin: 'https://other.invalid' })
  reportHeight(frame, 900, { source: window })
  reportHeight(frame, 0)
  expect(readStatus()).toBe('pending')

  reportHeight(frame, 840)
  expect(readStatus()).toBeUndefined()
  expect(frame.style.visibility).toBe('')
  expect(slot.style.height).toBe('100%')
  expect(slot.style.overflowY).toBe('auto')
  expect(slot.getAttribute('role')).toBe('region')
  expect(slot.getAttribute('aria-label')).toBe('Экскурсии рядом с этим местом')
  expect(slot.tabIndex).toBe(0)
  expect(frame.style.height).toBe('840px')
  expect(frame.hasAttribute('aria-hidden')).toBe(false)
  expect(frame.hasAttribute('tabindex')).toBe(false)

  reportHeight(frame, 1350)
  expect(frame.style.height).toBe('1350px')
  expect(slot.style.height).toBe('100%')
  act(() => jest.advanceTimersByTime(15_000))
  expect(readFrame()).toBe(frame)
})

it('settles a silent frame and starts a fresh attempt when the location changes', () => {
  act(() => root.render(<BelkrajWidget points={MINSK} countryCode="BY" renderStatus={renderStatus} />))
  act(reveal)
  const oldFrame = readFrame()
  const oldWindow = oldFrame.contentWindow
  const slot = oldFrame.parentElement
  act(() => jest.advanceTimersByTime(15_000))
  expect(readStatus()).toBe('unavailable')
  expect(readFrame()).toBeNull()
  expect(slot?.style.height).toBe('100%')
  expect(slot?.style.overflowY).toBe('hidden')
  expect(slot?.hasAttribute('tabindex')).toBe(false)

  act(() => root.render(<BelkrajWidget points={KRAKOW} countryCode="PL" renderStatus={renderStatus} />))
  act(reveal)
  const frame = readFrame()
  expect(frame).not.toBe(oldFrame)
  expect(readStatus()).toBe('pending')
  reportHeight(frame, 660, { source: oldWindow })
  expect(readStatus()).toBe('pending')
  reportHeight(frame, 720)
  expect(frame.parentElement?.style.height).toBe('100%')
  expect(frame.style.height).toBe('720px')
})

it('preserves the default quest presentation', () => {
  act(() => root.render(<BelkrajWidget points={MINSK} countryCode="BY" />))
  act(reveal)
  const frame = readFrame()
  expect(readStatus()).toBeUndefined()
  expect(frame.style.visibility).toBe('')
  expect(frame.parentElement?.style.height).toBe('1244px')
  act(() => jest.advanceTimersByTime(15_000))
  expect(readFrame()).toBe(frame)
})
