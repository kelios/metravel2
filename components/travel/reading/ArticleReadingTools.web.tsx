import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from '@/i18n/LocaleProvider'
import { translate as i18nT } from '@/i18n'
import { useThemedColors } from '@/hooks/useTheme'
import { getAuthSessionGeneration, useAuthStore } from '@/stores/authStore'
import { getSessionWriteMark } from '@/utils/authTokenStore'
import { getAuthTransitionRevision, isAuthTransitionBlocked } from '@/utils/authTransition'
import { isActualPublicArticleReadingPath } from './articleReadingPublicPath'
import { isSupportedLocale, DEFAULT_LOCALE } from '@/i18n/config'
import { WEB_RICH_TEXT_CLASS } from '@/components/travel/stableContent/webStyles'
import type { ArticleReadingToolsProps } from './ArticleReadingTools.types'
import ArticleReadingToolsPlaceholder, { READING_TOOLS_BORDER, READING_TOOLS_BUTTON_SIZE, READING_TOOLS_MARGIN_BOTTOM, READING_TOOLS_PADDING } from './ArticleReadingToolsPlaceholder'
import { articleScrollOwner, currentReadingHeading, isVisibleArticleBody, findArticleMatches, readReadingHeading, readingOwner, saveReadingHeading,
  scrollReadingTarget, visibleArticleHeadings, type ReadingIdentity } from './articleReadingModel.web'
import { bindArticleReadingAnchorInset } from './articleReadingAnchorInset.web'
import { consumeArticleSearchIntent, isCurrentArticleSearchIntent, useArticleReadingSearchRequest } from './articleReadingSearchRequest.web'

function resolveContainer(value: unknown): HTMLElement | null {
  if (value instanceof HTMLElement) return value
  const host = value as { getNativeNode?: () => unknown; _nativeNode?: unknown } | null
  const node = host?.getNativeNode?.() ?? host?._nativeNode
  return node instanceof HTMLElement ? node : null
}

function storage(): Storage | null {
  try { return window.localStorage } catch { return null }
}

function isCurrentReadingOwner(identity: ReadingIdentity | null, generation: number, mark: number, transition: number): boolean {
  if (!identity || isAuthTransitionBlocked() || transition !== getAuthTransitionRevision()
    || generation !== getAuthSessionGeneration() || mark !== getSessionWriteMark()) return false
  const auth = useAuthStore.getState()
  return readingOwner(auth.authReady, auth.isAuthenticated, auth.userId) === identity.owner
}

function ReadingTools({ container, identity, articleId, publicPath, generation, mark, transition }: { container: ArticleReadingToolsProps['container']; identity: ReadingIdentity | null; articleId: number; publicPath: string; generation: number; mark: number; transition: number }) {
  const colors = useThemedColors()
  const [bodyState, setBodyState] = useState<{ body: HTMLElement; version: number } | null>(null)
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [index, setIndex] = useState(-1)
  const [hashActive, setHashActive] = useState(true)
  const [resumeKey, setResumeKey] = useState<string | null>(null)
  const [jumped, setJumped] = useState(false)
  const lastSaved = useRef<string | null>(null)
  const pendingSearch = useArticleReadingSearchRequest(state => state.pending)
  const inputRef = useRef<HTMLInputElement | null>(null)
  const toolbarRef = useRef<HTMLDivElement | null>(null)
  const [focusRequest, setFocusRequest] = useState(0)

  useEffect(() => {
    const root = resolveContainer(container.current)
    if (!root) return
    let body: HTMLElement | null = null
    const visibilityAttributes = ['hidden', 'aria-hidden', 'inert', 'style', 'class', 'open', 'data-private', 'contenteditable']
    const update = () => {
      const next = root.querySelector<HTMLElement>(`.${WEB_RICH_TEXT_CLASS}`)
      if (next !== body) {
        resizeObserver?.disconnect()
        if (next) resizeObserver?.observe(next)
      }
      body = next
      setBodyState(prior => next ? { body: next, version: (prior?.version ?? 0) + 1 } : null)
    }
    const resizeObserver = typeof ResizeObserver === 'function' ? new ResizeObserver(update) : null
    update()
    const observer = new MutationObserver(records => {
      const current = root.querySelector<HTMLElement>(`.${WEB_RICH_TEXT_CLASS}`)
      if (current === body && !records.some(record => body?.contains(record.target)
        || (record.type === 'attributes' && (record.target as Element).contains(body)))) return
      // A formerly visible result must disappear as soon as its DOM or
      // ancestor visibility changes. Do not retain the old snippet until rAF.
      update()
    })
    observer.observe(root, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: visibilityAttributes })
    for (let ancestor = root.parentElement; ancestor; ancestor = ancestor.parentElement) {
      observer.observe(ancestor, { attributes: true, attributeFilter: visibilityAttributes })
    }
    const toggle = (event: Event) => { if (body?.contains(event.target as Node)) update() }
    root.addEventListener('toggle', toggle, true)
    window.addEventListener('resize', update)
    return () => { observer.disconnect(); resizeObserver?.disconnect(); root.removeEventListener('toggle', toggle, true); window.removeEventListener('resize', update) }
  }, [container])

  useEffect(() => {
    const update = () => setHashActive(Boolean(window.location.hash))
    update()
    window.addEventListener('hashchange', update)
    window.addEventListener('popstate', update)
    return () => { window.removeEventListener('hashchange', update); window.removeEventListener('popstate', update) }
  }, [])

  useEffect(() => {
    const disk = storage()
    setResumeKey(identity && disk && isActualPublicArticleReadingPath(publicPath)
      && isCurrentReadingOwner(identity, generation, mark, transition) ? readReadingHeading(disk, identity) : null)
  }, [identity, publicPath, generation, mark, transition])

  const body = bodyState?.body
  const bodyVisible = Boolean(body && isVisibleArticleBody(body) && isActualPublicArticleReadingPath(publicPath))
  useLayoutEffect(() => {
    const root = resolveContainer(container.current)
    if (!bodyVisible || !body || !root || !toolbarRef.current) return
    return bindArticleReadingAnchorInset(root, body, toolbarRef.current)
  }, [body, bodyVisible, container])
  const headings = useMemo(() => bodyState ? visibleArticleHeadings(bodyState.body) : [], [bodyState])
  const matches = useMemo(() => open && bodyState ? findArticleMatches(bodyState.body, query) : [], [open, bodyState, query])

  useEffect(() => { setIndex(-1) }, [query, bodyState?.version])

  useEffect(() => {
    if (!pendingSearch) return
    let cancelled = false
    let retry: ReturnType<typeof setTimeout> | null = null
    const reveal = () => {
      if (cancelled) return
      if (!isActualPublicArticleReadingPath(publicPath) || !isCurrentArticleSearchIntent(pendingSearch, articleId, publicPath)) {
        // Only discard an expired intent or one from a different routed page.
        // Another still-live description instance may be mounting the same page.
        if (Date.now() > pendingSearch.expiresAt || window.location.pathname !== pendingSearch.path) consumeArticleSearchIntent(pendingSearch)
        return
      }
      // Mobile section modal makes the app root inert until dismissal.
      // No DOM indexing/focus while hidden; wait for its normal close/open flow.
      if (!body || !isVisibleArticleBody(body)) {
        retry = setTimeout(reveal, 80)
        return
      }
      if (!consumeArticleSearchIntent(pendingSearch)) return
      setOpen(true)
      setFocusRequest(pendingSearch.nonce)
    }
    reveal()
    return () => { cancelled = true; if (retry) clearTimeout(retry) }
  }, [pendingSearch, articleId, body, publicPath])

  useEffect(() => {
    if (open && focusRequest) inputRef.current?.focus({ preventScroll: true })
  }, [open, focusRequest])
  useEffect(() => {
    if (!identity || !body || !headings.length) return
    let intentUntil = 0
    let timer: ReturnType<typeof setTimeout> | null = null
    const intent = (event: Event) => {
      if (event.type === 'keydown') {
        const key = (event as KeyboardEvent).key
        if (!['ArrowDown', 'ArrowUp', 'PageDown', 'PageUp', 'Home', 'End', ' '].includes(key)) return
        if ((event.target as Element | null)?.closest?.('input,textarea,button,[contenteditable="true"]')) return
      }
      intentUntil = Date.now() + 1500
    }
    const save = () => {
      timer = null
      if (Date.now() > intentUntil || !body.isConnected || !isActualPublicArticleReadingPath(publicPath)
        || !isCurrentReadingOwner(identity, generation, mark, transition)) return
      const heading = currentReadingHeading(body, headings)
      const disk = storage()
      if (heading && disk && heading.key !== lastSaved.current) {
        saveReadingHeading(disk, identity, heading.key)
        lastSaved.current = heading.key
      }
    }
    const scroll = (event: Event) => {
      const owner = articleScrollOwner(body)
      if (owner ? event.target !== owner : event.target !== document && event.target !== window) return
      if (Date.now() > intentUntil || timer) return
      timer = setTimeout(save, 160)
    }
    window.addEventListener('wheel', intent, { passive: true })
    window.addEventListener('touchmove', intent, { passive: true })
    window.addEventListener('keydown', intent)
    window.addEventListener('scroll', scroll, true)
    return () => {
      window.removeEventListener('wheel', intent); window.removeEventListener('touchmove', intent)
      window.removeEventListener('keydown', intent); window.removeEventListener('scroll', scroll, true)
      if (timer) clearTimeout(timer)
    }
  }, [body, headings, identity, publicPath, generation, mark, transition])

  // No SSR/first hydration chrome for absent/hidden body. Search is explicit,
  // local and confined to the author's visible island, never the outer page.
  if (!isActualPublicArticleReadingPath(publicPath)) return null
  if (!body) return <ArticleReadingToolsPlaceholder />
  if (!bodyVisible) return null
  const saved = !hashActive && !jumped && isCurrentReadingOwner(identity, generation, mark, transition) ? headings.find(heading => heading.key === resumeKey) : undefined
  const clear = () => {
    setQuery(''); setIndex(-1)
    inputRef.current?.focus({ preventScroll: true })
  }
  const step = (direction: 1 | -1) => {
    if (!matches.length || !isActualPublicArticleReadingPath(publicPath)) return
    const next = index < 0 ? (direction === 1 ? 0 : matches.length - 1) : (index + direction + matches.length) % matches.length
    if (scrollReadingTarget(body, matches[next])) setIndex(next)
  }
  const buttonStyle: React.CSSProperties = {
    minHeight: READING_TOOLS_BUTTON_SIZE, minWidth: READING_TOOLS_BUTTON_SIZE, padding: '7px 10px', border: `1px solid ${colors.border}`,
    borderRadius: 8, color: colors.text, background: colors.surface, cursor: 'pointer', font: 'inherit',
  }
  return (
    <div ref={toolbarRef} style={{ position: 'sticky', top: 'var(--article-reading-tools-sticky-top,8px)', zIndex: 2, background: colors.surface, color: colors.text,
      padding: READING_TOOLS_PADDING, border: `${READING_TOOLS_BORDER}px solid ${colors.border}`, borderRadius: 10, marginBottom: READING_TOOLS_MARGIN_BOTTOM }}
      data-testid="article-reading-tools">
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
        {saved && <button type="button" style={buttonStyle} onClick={() => {
          if (isCurrentReadingOwner(identity, generation, mark, transition) && isActualPublicArticleReadingPath(publicPath) && !window.location.hash && scrollReadingTarget(body, saved.element)) setJumped(true)
        }}>{i18nT('travel:readingTools.resume')}</button>}
        <button type="button" style={buttonStyle} aria-expanded={open} onClick={() => {
          setOpen(prior => !prior); setQuery(''); setIndex(-1)
        }}>{open ? i18nT('travel:readingTools.close') : i18nT('travel:readingTools.find')}</button>
      </div>
      {open && (
        <div role="search" aria-label={i18nT('travel:readingTools.find')} style={{ display: 'grid', gap: 6, marginTop: 6 }}>
          <input ref={inputRef} type="search" value={query} maxLength={100} aria-label={i18nT('travel:readingTools.query')}
            placeholder={i18nT('travel:readingTools.query')} style={{ ...buttonStyle, width: '100%', boxSizing: 'border-box' }}
            onChange={event => setQuery(event.target.value)} onKeyDown={event => {
              if (event.key === 'Enter') { event.preventDefault(); step(event.shiftKey ? -1 : 1) }
              if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); clear() }
            }} />
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            <button type="button" style={buttonStyle} disabled={!matches.length} onClick={() => step(-1)}>{i18nT('travel:readingTools.previous')}</button>
            <button type="button" style={buttonStyle} disabled={!matches.length} onClick={() => step(1)}>{i18nT('travel:readingTools.next')}</button>
            <button type="button" style={buttonStyle} disabled={!query} onClick={clear}>{i18nT('travel:readingTools.clear')}</button>
          </div>
          {query.trim() && <div role="status" aria-live="polite">
            {matches.length
              ? index < 0
                ? i18nT('travel:readingTools.total', { count: matches.length, suffix: matches.length === 200 ? '+' : '' })
                : i18nT('travel:readingTools.count', { current: Math.max(0, index + 1), count: matches.length, suffix: matches.length === 200 ? '+' : '' })
              : i18nT('travel:readingTools.noMatches')}
            {matches[Math.max(0, index)] && <div style={{ overflowWrap: 'anywhere' }}>{matches[Math.max(0, index)].snippet}</div>}
          </div>}
        </div>
      )}
    </div>
  )
}

export default function ArticleReadingTools({ container, articleId, publicPath, contentLocale, revision }: ArticleReadingToolsProps) {
  const { i18n } = useTranslation()
  const owner = useAuthStore(state => isAuthTransitionBlocked() ? null : readingOwner(state.authReady, state.isAuthenticated, state.userId))
  const resolvedLanguage = i18n.resolvedLanguage
  const uiLocale = isSupportedLocale(resolvedLanguage) ? resolvedLanguage : DEFAULT_LOCALE
  const articleLocale = isSupportedLocale(contentLocale) ? contentLocale : 'und'
  const generation = getAuthSessionGeneration()
  const mark = getSessionWriteMark()
  const transition = getAuthTransitionRevision()
  const identity = useMemo(() => owner ? { owner, article: articleId, locale: `${uiLocale}:${articleLocale}`, revision } : null,
    [owner, articleId, uiLocale, articleLocale, revision])
  // Remount when article, authenticated identity, locale or content revision changes.
  if (!isActualPublicArticleReadingPath(publicPath)) return null
  return <ReadingTools key={JSON.stringify([owner, articleId, publicPath, uiLocale, articleLocale, revision, generation, mark, transition])} container={container} identity={identity} articleId={articleId} publicPath={publicPath} generation={generation} mark={mark} transition={transition} />
}
