/** @jest-environment jsdom */

import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import ArticleReaderFrame from '@/components/travel/reading/ArticleReaderFrame.web'

jest.mock('@/i18n/LocaleProvider', () => ({ useTranslation: () => ({ t: (key: string) => key }) }))

it('#4796 keeps the same article DOM and restores adjacent actions and reading position on exit', async () => {
  const container = document.createElement('div')
  const outside = document.createElement('button')
  outside.textContent = 'Map fixture'
  document.body.append(outside, container)
  const root = createRoot(container)
  const page = (id = 7) => <ArticleReaderFrame key={id} articleId={id}>
    <div className="travel-rich-text"><p>First paragraph</p><p><a href="/travels/fixture">Second paragraph</a></p></div>
  </ArticleReaderFrame>
  const scrollBy = jest.spyOn(window, 'scrollBy').mockImplementation(() => undefined)
  try {
    await act(async () => root.render(page()))
    const frame = container.querySelector<HTMLElement>('[data-reader-frame]')!
    const body = frame.querySelector('.travel-rich-text')!
    const paragraphs = [...body.querySelectorAll('p')]
    const bounds = (top: number, height: number) => ({ top, bottom: top + height, height, left: 0, right: 100, width: 100, x: 0, y: top, toJSON: () => ({}) } as DOMRect)
    for (const [index, node] of paragraphs.entries()) {
      node.getBoundingClientRect = () => bounds(frame.dataset.readerActive === 'true' ? 100 + index * 250 - frame.scrollTop : 40 + index * 180, 160)
    }
    const toolbar = frame.querySelector<HTMLElement>('[data-reader-toolbar]')!
    toolbar.getBoundingClientRect = () => bounds(0, 60)
    const control = toolbar.querySelector('button')!
    await act(async () => control.click())
    expect(frame.getAttribute('role')).toBe('dialog')
    expect(frame.getAttribute('aria-modal')).toBe('true')
    expect(outside.hasAttribute('inert')).toBe(true)
    expect(frame.querySelector('.travel-rich-text')).toBe(body)
    expect(frame.querySelectorAll('.travel-rich-text')).toHaveLength(1)
    frame.scrollTop = 320
    await act(async () => toolbar.querySelector<HTMLButtonElement>('[aria-label="travel:readerMode.larger"]')!.click())
    expect(frame.dataset.readerSize).toBe('large')
    expect(frame.scrollTop).toBe(320)
    await act(async () => toolbar.querySelector<HTMLButtonElement>('[aria-pressed]')!.click())
    expect(frame.dataset.readerDark).toBe('true')
    await act(async () => frame.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })))
    expect(frame.getAttribute('role')).toBeNull()
    expect(outside.hasAttribute('inert')).toBe(false)
    expect(scrollBy).toHaveBeenCalled()
    expect(frame.querySelector('.travel-rich-text')).toBe(body)
    expect(document.activeElement).toBe(control)
    await act(async () => control.click())
    expect(outside.hasAttribute('inert')).toBe(true)
    await act(async () => root.render(page(8)))
    expect(outside.hasAttribute('inert')).toBe(false)
    expect(container.querySelector('[data-reader-active="true"]')).toBeNull()
  } finally {
    await act(async () => root.unmount())
    scrollBy.mockRestore()
    container.remove(); outside.remove()
  }
})
