/** @jest-environment jsdom */

import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { renderToString } from 'react-dom/server'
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
    // Страница вокруг не рисуется: иначе шапка сайта закрывает кнопку выхода.
    expect(getComputedStyle(outside).visibility).toBe('hidden')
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
    expect(getComputedStyle(outside).visibility).not.toBe('hidden')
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

it('shares one row between the date, the reserved search place and the reader entry', async () => {
  const markup = document.createElement('div')
  markup.innerHTML = renderToString(<ArticleReaderFrame articleId={7} intro={<span>2026</span>} hasTools><p>Text</p></ArticleReaderFrame>)
  const row = markup.querySelector('[data-reader-toolbar-row]')!
  expect([...row.children].map(node => node.getAttribute('data-reader-intro') ?? node.getAttribute('data-reader-tools') ?? node.textContent))
    .toEqual(['', 'reserved', 'Aatravel:readerMode.enter'])
  expect(row.querySelector('[data-reader-intro]')!.textContent).toBe('2026')
})

it('releases the fixed reader from the scroll transform and the page containment only while it is open', async () => {
  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)
  const styleOf = (id: string) => getComputedStyle(container.querySelector(`[data-testid="${id}"]`)!)
  try {
    await act(async () => root.render(<div data-testid="travel-details-page">
      <style>{'[data-testid="travel-details-page"]{contain:layout}[data-testid="travel-details-scroll"]{transform:translateZ(0)}'}</style>
      <div data-testid="travel-details-scroll">
        <ArticleReaderFrame articleId={7}><p>Text</p></ArticleReaderFrame>
      </div>
    </div>))
    const control = container.querySelector<HTMLButtonElement>('[aria-expanded]')!
    expect(styleOf('travel-details-scroll').getPropertyValue('transform')).toBe('translateZ(0)')
    await act(async () => control.click())
    expect(styleOf('travel-details-scroll').getPropertyValue('transform')).toBe('none')
    expect(styleOf('travel-details-page').getPropertyValue('contain')).toBe('none')
    await act(async () => control.click())
    expect(styleOf('travel-details-scroll').getPropertyValue('transform')).toBe('translateZ(0)')
  } finally {
    await act(async () => root.unmount())
    container.remove()
  }
})

it('hides page blocks mounted while the reader is open, but not dialogs portalled to body', async () => {
  const page = document.createElement('main')
  const container = document.createElement('div')
  page.append(container)
  document.body.append(page)
  const root = createRoot(container)
  const late = document.createElement('section')
  const dialog = document.createElement('div')
  try {
    await act(async () => root.render(<ArticleReaderFrame articleId={7}><p>Text</p></ArticleReaderFrame>))
    const control = container.querySelector<HTMLButtonElement>('[data-reader-toolbar] button')!
    await act(async () => control.click())
    await act(async () => { page.append(late); document.body.append(dialog); await Promise.resolve() })
    expect(late.hasAttribute('inert')).toBe(true)
    expect(getComputedStyle(late).visibility).toBe('hidden')
    expect(dialog.hasAttribute('inert')).toBe(false)
    expect(getComputedStyle(dialog).visibility).not.toBe('hidden')
    await act(async () => control.click())
    expect(late.hasAttribute('inert')).toBe(false)
    expect(getComputedStyle(late).visibility).not.toBe('hidden')
  } finally {
    await act(async () => root.unmount())
    page.remove(); dialog.remove()
  }
})

it('releases other screens when the article loses focus with the reader open, and isolates again on return', async () => {
  // Навигатор держит посещённые экраны соседями в одном контейнере и не размонтирует статью.
  const screens = document.createElement('main')
  const container = document.createElement('div')
  const catalog = document.createElement('div')
  const quest = document.createElement('div')
  screens.append(catalog, container)
  document.body.append(screens)
  const focus = jest.spyOn(jest.requireMock<typeof import('expo-router')>('expo-router'), 'useIsFocused').mockReturnValue(true)
  const root = createRoot(container)
  const render = () => act(async () => root.render(<ArticleReaderFrame articleId={7}><p>Text</p></ArticleReaderFrame>))
  const isHidden = (node: HTMLElement) => [node.hasAttribute('inert'), getComputedStyle(node).visibility === 'hidden']
  try {
    await render()
    await act(async () => container.querySelector<HTMLButtonElement>('[data-reader-toolbar] button')!.click())
    expect(isHidden(catalog)).toEqual([true, true])
    focus.mockReturnValue(false)
    await render()
    await act(async () => { screens.append(quest); await Promise.resolve() })
    expect(isHidden(catalog)).toEqual([false, false])
    expect(isHidden(quest)).toEqual([false, false])
    // По этому признаку другие экраны решают, что открыт диалог: прокрутка колесом, «Наверх», Escape.
    expect(document.querySelector('[aria-modal="true"]')).toBeNull()
    focus.mockReturnValue(true)
    await render()
    expect(container.querySelector<HTMLElement>('[data-reader-frame]')!.dataset.readerActive).toBe('true')
    expect(isHidden(catalog)).toEqual([true, true])
    expect(isHidden(quest)).toEqual([true, true])
    expect(document.querySelector('[aria-modal="true"]')).not.toBeNull()
  } finally {
    await act(async () => root.unmount())
    focus.mockRestore()
    screens.remove()
  }
})
