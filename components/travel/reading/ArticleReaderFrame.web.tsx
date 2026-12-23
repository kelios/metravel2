import React, { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useTranslation } from '@/i18n/LocaleProvider'
import type { ArticleReaderFrameProps } from './ArticleReaderFrame.types'
import { ArticleReaderModalContext } from './articleReaderModalContext'

const READER_CSS = `
[data-reader-frame] > [data-reader-toolbar]{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin:8px 0}
[data-reader-frame] > [data-reader-toolbar] button{min-height:44px;padding:8px 12px;border:1px solid currentColor;border-radius:8px;background:var(--color-surface,#fff);color:var(--color-text,#202124);font:inherit;cursor:pointer}
[data-reader-frame][data-reader-active="true"]{position:fixed;inset:0;z-index:2147483000;overflow:auto;overscroll-behavior:contain;background:var(--reader-bg);color:var(--reader-ink);padding:0 max(12px,env(safe-area-inset-right)) env(safe-area-inset-bottom) max(12px,env(safe-area-inset-left));--reader-bg:#fff;--reader-ink:#202124;--reader-link:#0645ad;--reader-size:18px}
[data-reader-frame][data-reader-active="true"][data-reader-child-modal="true"]{z-index:900}
[data-reader-frame][data-reader-active="true"][data-reader-dark="true"]{--reader-bg:#151515;--reader-ink:#f7f7f7;--reader-link:#9dc8ff}
[data-reader-frame][data-reader-active="true"][data-reader-size="large"]{--reader-size:21px}
[data-reader-frame][data-reader-active="true"][data-reader-size="largest"]{--reader-size:24px}
[data-reader-frame][data-reader-active="true"] > [data-reader-toolbar]{position:sticky;top:0;z-index:10;max-width:760px;margin:0 auto;padding:8px 0;padding-top:max(8px,env(safe-area-inset-top));background:var(--reader-bg)}
[data-reader-frame][data-reader-active="true"] > [data-reader-toolbar] button{background:var(--reader-bg);color:var(--reader-ink)}
[data-reader-frame][data-reader-active="true"] .travel-rich-text{--travel-rich-breakout-width:min(100%,760px);max-width:760px!important;margin:0 auto!important;width:100%!important;padding:12px 8px 48px!important;font-size:var(--reader-size)!important;line-height:1.72!important;background:var(--reader-bg)!important;color:var(--reader-ink)!important}
[data-reader-frame][data-reader-active="true"] .travel-rich-text :is(p,li,blockquote,figcaption,td,th,span,div){font-size:inherit!important;color:var(--reader-ink)!important}
[data-reader-frame][data-reader-active="true"] .travel-rich-text :is(h1,h2,h3,h4,h5,h6){color:var(--reader-ink)!important}
[data-reader-frame][data-reader-active="true"] .travel-rich-text :is(h1,h2){font-size:1.55em!important}
[data-reader-frame][data-reader-active="true"] .travel-rich-text :is(h3,h4,h5,h6){font-size:1.25em!important}
[data-reader-frame][data-reader-active="true"] .travel-rich-text a,[data-reader-frame][data-reader-active="true"] .travel-rich-text a *{color:var(--reader-link)!important;text-decoration:underline}
[data-reader-frame][data-reader-active="true"] .travel-rich-text :is(p,li,blockquote,figcaption,td,th,span,div,pre){background-color:transparent!important}
[data-reader-frame][data-reader-active="true"] .travel-rich-text img{max-width:100%!important;height:auto!important}
`

type Anchor = { node: Element; index: number; fraction: number }
const readerBlocks = (frame: HTMLElement): Element[] =>
  [...frame.querySelectorAll('.travel-rich-text :is(p,h1,h2,h3,h4,h5,h6,li,figure,table,blockquote,img)')].filter(node => node.getBoundingClientRect().height > 0)

const scrollOwner = (frame: HTMLElement): HTMLElement | null => {
  if (frame.dataset.readerActive === 'true') return frame
  for (let parent = frame.parentElement; parent; parent = parent.parentElement) {
    if (/(auto|scroll)/.test(window.getComputedStyle(parent).overflowY) && parent.scrollHeight > parent.clientHeight) return parent
  }
  return null
}

const lineTop = (frame: HTMLElement): number => {
  if (frame.dataset.readerActive === 'true') return frame.querySelector('[data-reader-toolbar]')?.getBoundingClientRect().bottom ?? 0
  return Math.max(0, scrollOwner(frame)?.getBoundingClientRect().top ?? 0) + 72
}

function captureAnchor(frame: HTMLElement): Anchor | null {
  const blocks = readerBlocks(frame)
  const line = lineTop(frame)
  const index = blocks.findIndex(node => node.getBoundingClientRect().bottom > line)
  const node = blocks[index]
  if (!node) return null
  const bounds = node.getBoundingClientRect()
  return { node, index, fraction: Math.min(1, Math.max(0, (line - bounds.top) / bounds.height)) }
}

function restoreAnchor(frame: HTMLElement, anchor: Anchor | null) {
  if (!anchor) return
  const node = frame.contains(anchor.node) ? anchor.node : readerBlocks(frame)[anchor.index]
  if (!node) return
  const bounds = node.getBoundingClientRect()
  const delta = bounds.top + bounds.height * anchor.fraction - lineTop(frame)
  if (!Number.isFinite(delta)) return
  const owner = scrollOwner(frame)
  if (owner) owner.scrollTop += delta
  else window.scrollBy(0, delta)
}

// The same article body stays mounted. Siblings outside the overlay are inert,
// not removed from the page/index. Preserve whatever inert state they had.
function isolateFrame(frame: HTMLElement) {
  const changed: HTMLElement[] = []
  for (let current: HTMLElement | null = frame; current && current !== document.body; current = current.parentElement) {
    if (!current.parentElement) break
    for (const sibling of Array.from(current.parentElement.children)) {
      if (sibling === current || !(sibling instanceof HTMLElement) || sibling.hasAttribute('inert')) continue
      sibling.setAttribute('inert', '')
      changed.push(sibling)
    }
  }
  return () => { changed.forEach(node => node.removeAttribute('inert')) }
}

export default function ArticleReaderFrame({ articleId, children }: ArticleReaderFrameProps) {
  const { t } = useTranslation()
  const [active, setActive] = useState(false)
  const [size, setSize] = useState<'normal' | 'large' | 'largest'>('normal')
  const [dark, setDark] = useState(false)
  const frame = useRef<HTMLDivElement>(null)
  const control = useRef<HTMLButtonElement>(null)
  const anchor = useRef<Anchor | null>(null)
  const priorActive = useRef(false)
  const priorId = useRef(articleId)
  const remember = () => { if (frame.current) anchor.current = captureAnchor(frame.current) }
  const exit = () => { remember(); setActive(false) }

  useLayoutEffect(() => {
    if (priorId.current !== articleId) {
      priorId.current = articleId
      anchor.current = null
      setActive(false)
      return
    }
    const node = frame.current
    if (!node) return
    restoreAnchor(node, anchor.current)
    anchor.current = null
    if (priorActive.current !== active) {
      priorActive.current = active
      control.current?.focus({ preventScroll: true })
    }
  }, [active, articleId, size, dark])

  useEffect(() => {
    if (!active || !frame.current) return
    return isolateFrame(frame.current)
  }, [active, articleId])

  return <div ref={frame} data-reader-frame="" data-reader-active={active ? 'true' : 'false'} data-reader-dark={dark ? 'true' : 'false'} data-reader-size={size}
    role={active ? 'dialog' : undefined} aria-modal={active || undefined} aria-label={active ? t('travel:readerMode.title') : undefined}
    onKeyDown={event => {
      const target = event.target
      // React portal events bubble through their logical parent. Only the
      // focused reader itself (not a nested gallery/dialog) owns its keys.
      if (!active || event.defaultPrevented || !frame.current || frame.current.hasAttribute('inert')
        || !(target instanceof HTMLElement) || !frame.current.contains(target)
        || target.closest('[role="dialog"]') !== frame.current) return
      if (event.key === 'Escape') { event.preventDefault(); exit(); return }
      if (event.key !== 'Tab' || !frame.current) return
      const targets = Array.from(frame.current.querySelectorAll<HTMLElement>('button:not(:disabled),a[href],input:not(:disabled),[tabindex]:not([tabindex="-1"])'))
        .filter(node => node.getClientRects().length > 0 && !node.closest('[inert]'))
      const first = targets[0], last = targets.at(-1)
      if (event.shiftKey && document.activeElement === first && last) { event.preventDefault(); last.focus() }
      else if (!event.shiftKey && document.activeElement === last && first) { event.preventDefault(); first.focus() }
    }}>
    <style>{READER_CSS}</style>
    <div data-reader-toolbar="">
      <button ref={control} type="button" aria-expanded={active} onClick={() => { remember(); setActive(value => !value) }}>
        {t(active ? 'travel:readerMode.exit' : 'travel:readerMode.enter')}
      </button>
      {active ? <>
        <button type="button" disabled={size === 'normal'} aria-label={t('travel:readerMode.smaller')} onClick={() => { remember(); setSize(value => value === 'largest' ? 'large' : 'normal') }}>A−</button>
        <button type="button" disabled={size === 'largest'} aria-label={t('travel:readerMode.larger')} onClick={() => { remember(); setSize(value => value === 'normal' ? 'large' : 'largest') }}>A+</button>
        <button type="button" aria-pressed={dark} onClick={() => { remember(); setDark(value => !value) }}>{t('travel:readerMode.dark')}</button>
      </> : null}
    </div>
    <ArticleReaderModalContext.Provider value={active ? frame.current : null}>{children}</ArticleReaderModalContext.Provider>
  </div>
}
