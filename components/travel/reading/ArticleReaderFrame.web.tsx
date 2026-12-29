import React, { useLayoutEffect, useRef, useState } from 'react'
import Feather from '@expo/vector-icons/Feather'
import { useIsFocused } from 'expo-router'
import { useTranslation } from '@/i18n/LocaleProvider'
import type { ArticleReaderFrameProps } from './ArticleReaderFrame.types'
import { ArticleReaderModalContext } from './articleReaderModalContext'
import { ArticleReaderToolsSlotContext } from './articleReaderToolsSlotContext'

// Высота панели режима чтения: кнопки 44 px и поля по 8 px.
const ACTIVE_TOOLBAR_PX = 60
// Уже этой ширины ряда подписи прячутся визуально и остаются доступным именем кнопки.
const LABELS_MIN_PX = 700
// До этой ширины «Продолжить чтение» встаёт на место времени чтения: оба рядом не помещаются.
const RESUME_WITH_INTRO_MIN_PX = 900
const ISOLATED_ATTR = 'data-reader-isolated'
const VISUALLY_HIDDEN = 'position:absolute;width:1px;height:1px;margin:-1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap'
const ICON_ONLY = 'width:44px;padding:0'

// `transform` прокрутки (react-native-web ScrollView) и `contain` страницы статьи делают их
// опорой для `position:fixed`: режим чтения открывался выше экрана на величину прокрутки.
// Пока он открыт, оба свойства сняты, а остальная страница не рисуется: у родителей статьи
// свои слои (`z-index:0`), и шапка с нижним меню ложились поверх кнопки выхода.
const READER_CSS = `
[data-reader-frame] > [data-reader-toolbar]{container:article-reader-toolbar/inline-size;margin:0 0 8px}
[data-reader-toolbar-row]{display:flex;align-items:center;gap:8px;min-height:44px}
[data-reader-intro]{flex:1 1 0;min-width:0}
[data-reader-tools]{display:flex;gap:8px;flex:none}
[data-reader-tools="reserved"]{min-width:44px;justify-content:flex-end}
[data-reader-toolbar] button{display:inline-flex;align-items:center;justify-content:center;gap:8px;flex:none;min-width:44px;min-height:44px;padding:8px 12px;border:1px solid var(--color-border);border-radius:8px;background:var(--color-surface,#fff);color:var(--color-text,#202124);font:600 14px/20px -apple-system,BlinkMacSystemFont,"Segoe UI",system-ui,sans-serif;white-space:nowrap;cursor:pointer}
@container article-reader-toolbar (max-width:${LABELS_MIN_PX - 0.02}px){[data-reader-label]{${VISUALLY_HIDDEN}}[data-reader-toolbar-row] button:not([data-reader-resume]){${ICON_ONLY}}[data-reader-intro]:has([data-testid="travel-content-locale-notice"]) [data-testid="travel-reading-time"]{display:none}}
@container article-reader-toolbar (max-width:${RESUME_WITH_INTRO_MIN_PX - 0.02}px){[data-reader-toolbar-row]:has([data-reader-resume])>[data-reader-intro]{display:none}[data-reader-tools]:has([data-reader-resume]){flex:1;justify-content:space-between}}
[data-reader-frame][data-reader-active="true"]{position:fixed;inset:0;z-index:2147483000;overflow:auto;overscroll-behavior:contain;background:var(--reader-bg);color:var(--reader-ink);padding:0 max(12px,env(safe-area-inset-right)) env(safe-area-inset-bottom) max(12px,env(safe-area-inset-left));--reader-bg:#fff;--reader-ink:#202124;--reader-link:#0645ad;--reader-size:18px;--reader-toolbar-depth:calc(max(8px,env(safe-area-inset-top)) + ${ACTIVE_TOOLBAR_PX - 8}px);--article-reading-anchor-inset:calc(var(--reader-toolbar-depth) + 8px)}
[data-reader-frame][data-reader-active="true"][data-reader-child-modal="true"]{z-index:900}
[data-testid="travel-details-scroll"]:has([data-reader-active="true"]){transform:none!important}
[data-testid="travel-details-page"]:has([data-reader-active="true"]){contain:none!important}
[${ISOLATED_ATTR}]{visibility:hidden!important}
[data-reader-frame][data-reader-active="true"][data-reader-dark="true"]{--reader-bg:#151515;--reader-ink:#f7f7f7;--reader-link:#9dc8ff}
[data-reader-frame][data-reader-active="true"][data-reader-size="large"]{--reader-size:21px}
[data-reader-frame][data-reader-active="true"][data-reader-size="largest"]{--reader-size:24px}
[data-reader-frame][data-reader-active="true"] > [data-reader-toolbar]{position:sticky;top:0;z-index:10;max-width:760px;margin:0 auto;padding:8px 0;padding-top:max(8px,env(safe-area-inset-top));background:var(--reader-bg)}
[data-reader-frame][data-reader-active="true"] > [data-reader-toolbar] button{border-color:currentColor;background:var(--reader-bg);color:var(--reader-ink)}
[data-reader-frame][data-reader-active="true"] [data-reader-intro],[data-reader-frame][data-reader-active="true"] [data-reader-resume]{display:none}
[data-reader-frame][data-reader-active="true"] [data-testid="article-reading-tools"]{--article-reading-tools-sticky-top:var(--reader-toolbar-depth)!important;box-sizing:border-box;width:100%;max-width:760px;margin-inline:auto}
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
  const isolated: HTMLElement[] = []
  const isolate = (sibling: Node) => {
    if (!(sibling instanceof HTMLElement) || sibling.contains(frame) || sibling.hasAttribute(ISOLATED_ATTR)) return
    sibling.setAttribute(ISOLATED_ATTR, '')
    isolated.push(sibling)
    if (sibling.hasAttribute('inert')) return
    sibling.setAttribute('inert', '')
    changed.push(sibling)
  }
  // Отложенные блоки статьи монтируются и при открытом режиме чтения. За `body` не следим:
  // туда порталом встают галерея и диалоги, открытые из самого режима.
  const lateSiblings = new MutationObserver(records => records.forEach(record => record.addedNodes.forEach(isolate)))
  for (let current: HTMLElement | null = frame; current && current !== document.body; current = current.parentElement) {
    const parent: HTMLElement | null = current.parentElement
    if (!parent) break
    Array.from(parent.children).forEach(isolate)
    if (parent !== document.body) lateSiblings.observe(parent, { childList: true })
  }
  return () => {
    lateSiblings.disconnect()
    changed.forEach(node => node.removeAttribute('inert'))
    isolated.forEach(node => node.removeAttribute(ISOLATED_ATTR))
  }
}

export default function ArticleReaderFrame({ articleId, intro, hasTools = false, children }: ArticleReaderFrameProps) {
  const { t } = useTranslation()
  const isFocused = useIsFocused()
  const [active, setActive] = useState(false)
  const [size, setSize] = useState<'normal' | 'large' | 'largest'>('normal')
  const [dark, setDark] = useState(false)
  const [toolsSlot, setToolsSlot] = useState<HTMLElement | null>(null)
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

  // Навигатор не размонтирует статью после ухода. Без фокуса экрана изоляция скрыла бы
  // следующий экран, а `aria-modal` отключил бы на нём прокрутку колесом и «Наверх».
  const isOpenDialog = active && isFocused
  useLayoutEffect(() => {
    if (!isOpenDialog || !frame.current) return
    return isolateFrame(frame.current)
  }, [isOpenDialog, articleId])

  return <div ref={frame} data-reader-frame="" data-reader-active={active ? 'true' : 'false'} data-reader-dark={dark ? 'true' : 'false'} data-reader-size={size}
    role={isOpenDialog ? 'dialog' : undefined} aria-modal={isOpenDialog || undefined} aria-label={isOpenDialog ? t('travel:readerMode.title') : undefined}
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
    <div data-reader-toolbar=""><div data-reader-toolbar-row="">
      <div data-reader-intro="">{intro}</div>
      {active ? <>
        <button type="button" disabled={size === 'normal'} aria-label={t('travel:readerMode.smaller')} title={t('travel:readerMode.smaller')} onClick={() => { remember(); setSize(value => value === 'largest' ? 'large' : 'normal') }}>A−</button>
        <button type="button" disabled={size === 'largest'} aria-label={t('travel:readerMode.larger')} title={t('travel:readerMode.larger')} onClick={() => { remember(); setSize(value => value === 'normal' ? 'large' : 'largest') }}>A+</button>
        <button type="button" aria-pressed={dark} title={t('travel:readerMode.dark')} onClick={() => { remember(); setDark(value => !value) }}>
          <Feather name="moon" size={18} color="currentColor" aria-hidden /><span data-reader-label="">{t('travel:readerMode.dark')}</span>
        </button>
      </> : null}
      {/* Место кнопки поиска занято с серверного HTML: её чанк приходит позже и не сдвигает ряд (#4304). */}
      <div ref={setToolsSlot} data-reader-tools={hasTools ? 'reserved' : ''} />
      <button ref={control} type="button" aria-expanded={active} title={t(active ? 'travel:readerMode.exit' : 'travel:readerMode.enter')} onClick={() => { remember(); setActive(value => !value) }}>
        {active ? <Feather name="x" size={18} color="currentColor" aria-hidden /> : <span aria-hidden="true">Aa</span>}
        <span data-reader-label="">{t(active ? 'travel:readerMode.exit' : 'travel:readerMode.enter')}</span>
      </button>
    </div></div>
    <ArticleReaderModalContext.Provider value={active ? frame.current : null}>
      <ArticleReaderToolsSlotContext.Provider value={toolsSlot}>{children}</ArticleReaderToolsSlotContext.Provider>
    </ArticleReaderModalContext.Provider>
  </div>
}
