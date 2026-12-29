/** @jest-environment jsdom */
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { ViewInstance } from 'react-native'
import { i18n, translate, type TranslationKey } from '@/i18n'
import ArticleReadingTools from '@/components/travel/reading/ArticleReadingTools.web'
import { ArticleReaderToolsSlotContext } from '@/components/travel/reading/articleReaderToolsSlotContext'
import { saveReadingHeading, visibleArticleHeadings } from '@/components/travel/reading/articleReadingModel.web'
import { consumeArticleSearchIntent, isCurrentArticleSearchIntent, requestArticleReadingSearch,
  useArticleReadingSearchRequest } from '@/components/travel/reading/articleReadingSearchRequest.web'

let mockGeneration = 1
let mockMark = 1
let mockTransition = 1
let mockBlocked = false
const mockAuth = { authReady: true, isAuthenticated: false, userId: null as string | null }
jest.mock('@/stores/authStore', () => ({
  getAuthSessionGeneration: () => mockGeneration,
  useAuthStore: Object.assign((select: (state: typeof mockAuth) => unknown) => select(mockAuth), { getState: () => mockAuth }),
}))
jest.mock('@/utils/authTokenStore', () => ({ getSessionWriteMark: () => mockMark }))
jest.mock('@/utils/authTransition', () => ({ getAuthTransitionRevision: () => mockTransition, isAuthTransitionBlocked: () => mockBlocked }))
jest.mock('@/hooks/useTheme', () => ({ useThemedColors: () => ({ text: '#111', surface: '#fff', border: '#999' }) }))
// Use the initialized real locale runtime: the reading tools now use the
// typed compile-time translator, not a fixture which returns raw keys.
beforeEach(async () => { mockBlocked = false; mockTransition = 1; await i18n.changeLanguage('ru') })

// Кнопки входа рисуются в ряду даты над статьёй: в тестах это соседний с панелью узел.
const withSlot = (slot: HTMLElement, tools: React.ReactElement) =>
  <ArticleReaderToolsSlotContext.Provider value={slot}>{tools}</ArticleReaderToolsSlotContext.Provider>

describe('article reading actions after hydration', () => {
  it('puts the search entry into the shared row and keeps no bar over the text until search opens', async () => {
    const host = document.createElement('div')
    const mount = document.createElement('div')
    const slot = document.createElement('div')
    host.append(mount)
    document.body.append(slot, host)
    const app = createRoot(mount)
    const previousUrl = window.location.href
    window.history.replaceState({}, '', '/travels/second-article')
    const bar = () => mount.querySelector('[data-testid="article-reading-tools"]')
    try {
      await act(async () => {
        app.render(withSlot(slot, <ArticleReadingTools container={{ current: host as unknown as ViewInstance }} articleId={8} publicPath="/travels/second-article" contentLocale="ru" revision="abc-def" />))
      })
      expect(slot.querySelector('button')).toBeNull()
      await act(async () => {
        const body = document.createElement('div')
        body.className = 'travel-rich-text'
        body.innerHTML = '<h2>Section</h2>'
        host.append(body)
        await Promise.resolve()
      })
      const find = slot.querySelector('button')!
      expect(find.querySelector('[data-reader-label]')?.textContent).toBe(translate('travel:readingTools.find'))
      expect(find.getAttribute('aria-expanded')).toBe('false')
      expect(bar()).toBeNull()
      await act(async () => find.click())
      expect(find.getAttribute('aria-expanded')).toBe('true')
      expect(document.activeElement).toBe(bar()!.querySelector('input[type="search"]'))
      // Запрос из листа «Разделы» при уже открытом поиске возвращает фокус в поле.
      await act(async () => {
        (document.activeElement as HTMLElement).blur()
        requestArticleReadingSearch(8, '/travels/second-article')
      })
      expect(document.activeElement).toBe(bar()!.querySelector('input[type="search"]'))
      await act(async () => bar()!.querySelector<HTMLButtonElement>(`[aria-label="${translate('travel:readingTools.close')}"]`)!.click())
      expect(bar()).toBeNull()
      expect(document.activeElement).toBe(find)
    } finally {
      await act(async () => app.unmount())
      host.remove(); slot.remove()
      window.history.replaceState({}, '', previousUrl)
    }
  })

  it('only resumes on explicit click, suppresses the command on deep links, and clears on account change', async () => {
    const host = document.createElement('div')
    const scrollOwner = document.createElement('div')
    const mount = document.createElement('div')
    const slot = document.createElement('div')
    const body = document.createElement('div')
    body.className = 'travel-rich-text'
    const heading = document.createElement('h2')
    heading.textContent = 'Second section'
    body.appendChild(heading)
    scrollOwner.append(host)
    host.append(mount, body)
    document.body.append(slot, scrollOwner)
    scrollOwner.style.overflowY = 'scroll'
    Object.defineProperties(scrollOwner, { scrollHeight: { value: 1000 }, clientHeight: { value: 500 } })
    scrollOwner.scrollTo = jest.fn((options: { y?: number }) => { scrollOwner.scrollTop = options.y ?? 0 }) as unknown as typeof scrollOwner.scrollTo
    const bounds = (top:number, bottom:number) => ({top,bottom,left:0,right:100,width:100,height:bottom-top,x:0,y:top,toJSON:()=>({})})
    scrollOwner.getBoundingClientRect = () => bounds(0,500)
    heading.getBoundingClientRect = () => bounds(350,370)
    const container = { current: host as unknown as ViewInstance }
    const identity = { owner: 'guest', article: 8, locale: 'ru:ru', revision: 'abc-def' }
    saveReadingHeading(window.localStorage, identity, visibleArticleHeadings(body)[0].key)
    const app = createRoot(mount)
    const previousUrl = window.location.href
    window.history.replaceState({}, '', '/travels/second-article')
    const articleUrl = window.location.href
    const render = () => app.render(withSlot(slot, <ArticleReadingTools container={container} articleId={8} publicPath="/travels/second-article" contentLocale="ru" revision="abc-def" />))
    const button = (key: TranslationKey) => [slot, mount].flatMap(node => Array.from(node.querySelectorAll('button')))
      .find(node => node.textContent === translate(key) || node.querySelector('[data-reader-label]')?.textContent === translate(key) || node.getAttribute('aria-label') === translate(key))
    try {
      await act(async () => { render() })
      expect(button('travel:readingTools.resume')).toBeDefined()
      expect(scrollOwner.scrollTop).toBe(0)
      expect(scrollOwner.scrollTo).not.toHaveBeenCalled()
      // The verified facade may temporarily expose false/null with authReady.
      // A retained guest Resume must be inert before the next React commit.
      mockBlocked = true; mockTransition++
      await act(async () => { button('travel:readingTools.resume')!.click() })
      expect(scrollOwner.scrollTop).toBe(0)
      await act(async () => { render() })
      expect(button('travel:readingTools.resume')).toBeUndefined()
      mockBlocked = false; mockTransition++
      await act(async () => { render() })
      expect(button('travel:readingTools.resume')).toBeDefined()
      await act(async () => { button('travel:readingTools.resume')!.click() })
      expect(scrollOwner.scrollTop).toBe(222)
      expect(scrollOwner.scrollTo).not.toHaveBeenCalled()
      expect(window.location.href).toBe(articleUrl)
      await act(async () => { mockAuth.isAuthenticated = true; mockAuth.userId = '42'; render() })
      expect(button('travel:readingTools.resume')).toBeUndefined()
      await act(async () => {
        mockAuth.isAuthenticated = false; mockAuth.userId = null
        window.history.replaceState({}, '', '#section')
        render()
      })
      expect(button('travel:readingTools.resume')).toBeUndefined()
      expect(scrollOwner.scrollTop).toBe(222)
      expect(scrollOwner.scrollTo).not.toHaveBeenCalled()
      // Exact mobile sections action sends a one-shot intent; the modal
      // temporarily makes the real article inert, so there is no hidden search.
      await act(async () => { host.setAttribute('inert', ''); requestArticleReadingSearch(8, '/travels/second-article') })
      expect(mount.querySelector('input[type="search"]')).toBeNull()
      expect(useArticleReadingSearchRequest.getState().pending?.articleId).toBe(8)
      await act(async () => {
        host.removeAttribute('inert')
        await new Promise(resolve => setTimeout(resolve, 110))
      })
      const input = mount.querySelector<HTMLInputElement>('input[type="search"]')!
      expect(input).not.toBeNull()
      expect(document.activeElement).toBe(input)
      expect(useArticleReadingSearchRequest.getState().pending).toBeNull()
      const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
      await act(async () => {
        setValue!.call(input, 'second')
        input.dispatchEvent(new Event('input', { bubbles: true }))
      })
      expect(input.value).toBe('second')
      expect(mount.querySelector('[role="status"]')?.textContent).toContain('Second section')
      // Attribute-only changes must invalidate an already rendered snippet,
      // not merely protect a later search or click.
      for (const [attribute, value] of [['hidden', ''], ['aria-hidden', 'true'], ['style','display:none'], ['data-private',''], ['inert','']]) {
        await act(async () => { heading.setAttribute(attribute, value) })
        expect(mount.querySelector('[role="status"]')?.textContent).not.toContain('Second section')
        expect(button('travel:readingTools.next')?.disabled).toBe(true)
        await act(async () => { heading.removeAttribute(attribute) })
        expect(mount.querySelector('[role="status"]')?.textContent).toContain('Second section')
      }
      await act(async () => { input.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'Escape' })) })
      expect(input.value).toBe('')
      expect(document.activeElement).toBe(input)
      await act(async () => { button('travel:readingTools.close')!.click() })
      expect(mount.querySelector('input[type="search"]')).toBeNull()
    } finally {
      await act(async () => { app.unmount() })
      window.history.replaceState({}, '', previousUrl)
      window.localStorage.clear()
      scrollOwner.remove(); slot.remove()
      mockAuth.isAuthenticated = false; mockAuth.userId = null
      useArticleReadingSearchRequest.setState({ pending: null })
    }
  })

  it('scopes one-shot section intents to exact article and pathname, expires and cannot consume a newer request', () => {
    const priorUrl = window.location.href
    window.history.replaceState({}, '', '/travels/second-article')
    requestArticleReadingSearch(8, '/travels/second-article')
    const first = useArticleReadingSearchRequest.getState().pending!
    expect(isCurrentArticleSearchIntent(first, 8, window.location.pathname, first.expiresAt)).toBe(true)
    expect(isCurrentArticleSearchIntent(first, 9, window.location.pathname)).toBe(false)
    expect(isCurrentArticleSearchIntent(first, 8, '/different')).toBe(false)
    expect(isCurrentArticleSearchIntent(first, 8, window.location.pathname, first.expiresAt + 1)).toBe(false)
    requestArticleReadingSearch(9, '/travels/second-article')
    const next = useArticleReadingSearchRequest.getState().pending!
    expect(consumeArticleSearchIntent(first)).toBe(false)
    expect(useArticleReadingSearchRequest.getState().pending).toBe(next)
    expect(consumeArticleSearchIntent(next)).toBe(true)
    expect(consumeArticleSearchIntent(next)).toBe(false)
    window.history.replaceState({}, '', '/travels/8')
    expect(requestArticleReadingSearch(8, '/travels/8')).toBe(false)
    expect(requestArticleReadingSearch(8, '/travels/second-article')).toBe(false)
    expect(useArticleReadingSearchRequest.getState().pending).toBeNull()
    window.history.replaceState({}, '', priorUrl)
  })

  it('does not mount reading tools in an authenticated numeric preview or save on a stale generation', async () => {
    const previousUrl = window.location.href
    const host = document.createElement('div'), mount = document.createElement('div'), body = document.createElement('div'), slot = document.createElement('div')
    body.className = 'travel-rich-text'; body.innerHTML = '<h2>Section</h2>'
    const scrollOwner = document.createElement('div'); scrollOwner.style.overflowY = 'scroll'
    Object.defineProperties(scrollOwner, { scrollHeight: { value: 1000 }, clientHeight: { value: 500 } })
    scrollOwner.append(host); host.append(mount,body); document.body.append(scrollOwner)
    const bounds = (top:number, bottom:number) => ({top,bottom,left:0,right:100,width:100,height:bottom-top,x:0,y:top,toJSON:()=>({})})
    scrollOwner.getBoundingClientRect = () => bounds(0,500)
    body.getBoundingClientRect = () => bounds(-20,700)
    body.querySelector('h2')!.getBoundingClientRect = () => bounds(80,100)
    const container = { current: host as unknown as ViewInstance }
    const app = createRoot(mount)
    const draw = (path: string) => app.render(withSlot(slot, <ArticleReadingTools container={container} articleId={8} publicPath={path} contentLocale="ru" revision="abc-def" />))
    mockAuth.isAuthenticated=true; mockAuth.userId='42'; mockGeneration=1; mockMark=1
    try {
      window.history.replaceState({}, '', '/travels/8')
      await act(async () => { draw('/travels/8') })
      expect(slot.querySelector('button')).toBeNull()
      expect(window.localStorage.getItem('metravel.article-reading.v1')).toBeNull()
      window.history.replaceState({}, '', '/travels/second-article')
      await act(async () => { draw('/travels/second-article') })
      expect(slot.querySelector('button')).not.toBeNull()
      await act(async () => {
        window.dispatchEvent(new Event('wheel'))
        scrollOwner.dispatchEvent(new Event('scroll', { bubbles: true }))
        mockGeneration++; mockMark++
        await new Promise(resolve => setTimeout(resolve, 180))
      })
      expect(window.localStorage.getItem('metravel.article-reading.v1')).toBeNull()
      // A cold uncertain facade which looks like a guest is not verified.
      mockAuth.isAuthenticated=false; mockAuth.userId=null; mockBlocked=true; mockTransition++
      await act(async () => { draw('/travels/second-article') })
      await act(async () => {
        window.dispatchEvent(new Event('wheel'))
        scrollOwner.dispatchEvent(new Event('scroll', { bubbles: true }))
        await new Promise(resolve => setTimeout(resolve, 180))
      })
      expect(window.localStorage.getItem('metravel.article-reading.v1')).toBeNull()
      mockBlocked=false; mockTransition++; mockAuth.isAuthenticated=true; mockAuth.userId='42'
      // Control: fresh generation may record only on a real scroll intent.
      await act(async () => { draw('/travels/second-article') })
      await act(async () => {
        window.dispatchEvent(new Event('wheel'))
        scrollOwner.dispatchEvent(new Event('scroll', { bubbles: true }))
        await new Promise(resolve => setTimeout(resolve, 180))
      })
      expect(window.localStorage.getItem('metravel.article-reading.v1')).toContain('user:42')
    } finally {
      await act(async () => { app.unmount() }); scrollOwner.remove()
      window.history.replaceState({}, '', previousUrl); window.localStorage.clear()
      mockAuth.isAuthenticated=false; mockAuth.userId=null; mockGeneration=1; mockMark=1; mockBlocked=false; mockTransition=1
    }
  })

})
