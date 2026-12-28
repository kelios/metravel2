import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react'
import { StyleSheet } from 'react-native'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import { translate as i18nT } from '@/i18n'
import { inertMarkup, toInertHtml } from '@/utils/inertHtml'
import {
  clearGeneratedImageAlt,
  hasGeneratedImageAlt,
  serializeQuillContent,
  setGeneratedImageAlt,
} from './articleEditorQuillHelpers'
import { ensureArticleQuillFormats, preserveArticleStructure } from './articleEditorQuillStructure'

export { serializeQuillContent } from './articleEditorQuillHelpers'


type QuillInstance = any

type Props = {
  theme?: string
  value?: string
  onChange?: (html: string, delta: unknown, source: unknown) => void
  modules?: any
  placeholder?: string
  style?: any
  editorChromeAttrs?: {
    compact?: boolean
    fullscreen?: boolean
  }
}

const isTestEnv =
  typeof process !== 'undefined' &&
  (process as any)?.env &&
  ((process as any).env.NODE_ENV === 'test' || (process as any).env.JEST_WORKER_ID !== undefined)

let quillLoadPromise: Promise<any> | null = null
let quillCssLoadPromise: Promise<void> | null = null
const QUILL_EDITOR_WEB_STYLES_ID = 'article-editor-quill-web-styles'
const QUILL_EDITOR_THEME_LINK_ID = 'article-editor-quill-theme-link'
const QUILL_EDITOR_THEME_HREF = '/quill.snow.css'
export const ARTICLE_EDITOR_QUILL_WEB_CSS = `
[data-editor-chrome="article-editor"] {
  display: flex;
  flex-direction: column;
  width: 100%;
  min-width: 0;
  min-height: 0;
  overflow: visible;
}
[data-editor-chrome="article-editor"] .ql-toolbar.ql-snow {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 10px;
  padding: 12px 14px;
  border: 0;
  border-bottom: 1px solid var(--color-border);
  background: var(--color-surface);
  box-sizing: border-box;
}
[data-editor-chrome="article-editor"] .ql-toolbar.ql-snow .ql-formats {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px;
  margin-right: 0;
}
[data-editor-chrome="article-editor"] .ql-toolbar.ql-snow .ql-picker {
  max-width: 100%;
}
[data-editor-chrome="article-editor"] .ql-toolbar.ql-snow .ql-picker.ql-font,
[data-editor-chrome="article-editor"] .ql-toolbar.ql-snow .ql-picker.ql-size,
[data-editor-chrome="article-editor"] .ql-toolbar.ql-snow .ql-picker.ql-header {
  width: clamp(96px, 18vw, 160px);
}
[data-editor-chrome="article-editor"] .ql-toolbar.ql-snow .ql-picker-label {
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
}
[data-editor-chrome="article-editor"] .ql-toolbar.ql-snow .ql-picker-options {
  z-index: 30;
}
[data-editor-chrome="article-editor"] .ql-toolbar.ql-snow button,
[data-editor-chrome="article-editor"] .ql-toolbar.ql-snow .ql-picker-label,
[data-editor-chrome="article-editor"] .ql-toolbar.ql-snow .ql-picker-item {
  color: var(--color-textMuted);
  opacity: 1;
}
[data-editor-chrome="article-editor"] .ql-toolbar.ql-snow button,
[data-editor-chrome="article-editor"] .ql-toolbar.ql-snow .ql-picker-label {
  border-radius: 8px;
}
[data-editor-chrome="article-editor"] .ql-toolbar.ql-snow button svg,
[data-editor-chrome="article-editor"] .ql-toolbar.ql-snow .ql-picker-label svg {
  opacity: 1;
}
[data-editor-chrome="article-editor"] .ql-toolbar.ql-snow .ql-stroke {
  stroke: var(--color-textMuted);
}
[data-editor-chrome="article-editor"] .ql-toolbar.ql-snow .ql-fill,
[data-editor-chrome="article-editor"] .ql-toolbar.ql-snow .ql-stroke.ql-fill {
  fill: var(--color-textMuted);
}
[data-editor-chrome="article-editor"] .ql-toolbar.ql-snow button:hover,
[data-editor-chrome="article-editor"] .ql-toolbar.ql-snow button:focus,
[data-editor-chrome="article-editor"] .ql-toolbar.ql-snow .ql-picker-label:hover,
[data-editor-chrome="article-editor"] .ql-toolbar.ql-snow .ql-picker-label:focus,
[data-editor-chrome="article-editor"] .ql-toolbar.ql-snow .ql-picker.ql-expanded .ql-picker-label {
  color: var(--color-text);
  background: var(--color-backgroundTertiary);
}
[data-editor-chrome="article-editor"] .ql-toolbar.ql-snow button:hover .ql-stroke,
[data-editor-chrome="article-editor"] .ql-toolbar.ql-snow button:focus .ql-stroke,
[data-editor-chrome="article-editor"] .ql-toolbar.ql-snow .ql-picker-label:hover .ql-stroke,
[data-editor-chrome="article-editor"] .ql-toolbar.ql-snow .ql-picker-label:focus .ql-stroke,
[data-editor-chrome="article-editor"] .ql-toolbar.ql-snow .ql-picker.ql-expanded .ql-picker-label .ql-stroke {
  stroke: var(--color-text);
}
[data-editor-chrome="article-editor"] .ql-toolbar.ql-snow button:hover .ql-fill,
[data-editor-chrome="article-editor"] .ql-toolbar.ql-snow button:focus .ql-fill,
[data-editor-chrome="article-editor"] .ql-toolbar.ql-snow .ql-picker-label:hover .ql-fill,
[data-editor-chrome="article-editor"] .ql-toolbar.ql-snow .ql-picker-label:focus .ql-fill,
[data-editor-chrome="article-editor"] .ql-toolbar.ql-snow .ql-picker.ql-expanded .ql-picker-label .ql-fill {
  fill: var(--color-text);
}
[data-editor-chrome="article-editor"] .ql-toolbar.ql-snow button.ql-active,
[data-editor-chrome="article-editor"] .ql-toolbar.ql-snow .ql-picker-label.ql-active,
[data-editor-chrome="article-editor"] .ql-toolbar.ql-snow .ql-picker-item.ql-selected {
  color: var(--color-primaryText);
  background: var(--color-primarySoft);
}
[data-editor-chrome="article-editor"] .ql-toolbar.ql-snow button.ql-active .ql-stroke,
[data-editor-chrome="article-editor"] .ql-toolbar.ql-snow .ql-picker-label.ql-active .ql-stroke,
[data-editor-chrome="article-editor"] .ql-toolbar.ql-snow .ql-picker-item.ql-selected .ql-stroke {
  stroke: var(--color-primaryText);
}
[data-editor-chrome="article-editor"] .ql-toolbar.ql-snow button.ql-active .ql-fill,
[data-editor-chrome="article-editor"] .ql-toolbar.ql-snow .ql-picker-label.ql-active .ql-fill,
[data-editor-chrome="article-editor"] .ql-toolbar.ql-snow .ql-picker-item.ql-selected .ql-fill {
  fill: var(--color-primaryText);
}
[data-editor-chrome="article-editor"] .ql-toolbar.ql-snow button[disabled],
[data-editor-chrome="article-editor"] .ql-toolbar.ql-snow button.ql-disabled,
[data-editor-chrome="article-editor"] .ql-toolbar.ql-snow .ql-picker-label.ql-disabled {
  color: var(--color-textSubtle);
  opacity: 1;
}
[data-editor-chrome="article-editor"] .ql-toolbar.ql-snow button[disabled] .ql-stroke,
[data-editor-chrome="article-editor"] .ql-toolbar.ql-snow button.ql-disabled .ql-stroke,
[data-editor-chrome="article-editor"] .ql-toolbar.ql-snow .ql-picker-label.ql-disabled .ql-stroke {
  stroke: var(--color-textSubtle);
}
[data-editor-chrome="article-editor"] .ql-toolbar.ql-snow button[disabled] .ql-fill,
[data-editor-chrome="article-editor"] .ql-toolbar.ql-snow button.ql-disabled .ql-fill,
[data-editor-chrome="article-editor"] .ql-toolbar.ql-snow .ql-picker-label.ql-disabled .ql-fill {
  fill: var(--color-textSubtle);
}
[data-editor-chrome="article-editor"] .ql-toolbar.ql-snow .ql-picker-options {
  background: var(--color-surfaceElevated);
  border-color: var(--color-borderStrong);
  box-shadow: var(--shadow-medium);
}
/* The quill.snow theme uses light-only constants for the editor body: black text,
   an rgba(0,0,0,.6) placeholder, #06c links, #ccc/#000 borders, and a white tooltip.
   Those reach only 1.3–2.6:1 in dark mode, so the editor body uses the same tokens
   as the WebView editor in articleEditorNativeHtml.ts. */
[data-editor-chrome="article-editor"] .ql-editor {
  color: var(--color-text);
}
[data-editor-chrome="article-editor"] .ql-editor.ql-blank::before {
  color: var(--color-textMuted);
  font-style: normal;
}
[data-editor-chrome="article-editor"] .ql-editor a {
  color: var(--color-primaryText);
}
[data-editor-chrome="article-editor"] .ql-snow .ql-editor blockquote {
  border-left-color: var(--color-borderStrong);
  color: var(--color-textMuted);
}
[data-editor-chrome="article-editor"] .ql-snow .ql-editor code {
  background-color: var(--color-backgroundTertiary);
  color: var(--color-text);
}
[data-editor-chrome="article-editor"] .ql-editor td {
  border-color: var(--color-textSubtle);
}
[data-editor-chrome="article-editor"] .ql-snow .ql-editor li > .ql-ui {
  color: var(--color-textMuted);
}
[data-editor-chrome="article-editor"] .ql-snow .ql-tooltip {
  background-color: var(--color-surfaceElevated);
  border-color: var(--color-borderStrong);
  box-shadow: var(--shadow-medium);
  color: var(--color-text);
}
[data-editor-chrome="article-editor"] .ql-snow .ql-tooltip a {
  color: var(--color-primaryText);
}
[data-editor-chrome="article-editor"] .ql-snow .ql-tooltip input[type=text] {
  background-color: var(--color-surface);
  border-color: var(--color-borderStrong);
  color: var(--color-text);
}
[data-editor-chrome="article-editor"] .ql-snow .ql-tooltip a.ql-action::after {
  border-right-color: var(--color-borderStrong);
}
[data-editor-chrome="article-editor"] .ql-container.ql-snow {
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  border: 0;
  min-height: 0;
  height: auto;
  overflow: hidden;
  background: var(--color-surface);
}
[data-editor-chrome="article-editor"][data-fullscreen="false"][data-compact="false"] .ql-container.ql-snow {
  max-height: 560px;
}
[data-editor-chrome="article-editor"][data-fullscreen="false"][data-compact="true"] .ql-container.ql-snow {
  max-height: 460px;
}
[data-editor-chrome="article-editor"] .ql-editor {
  flex: 1 1 auto;
  min-width: 0;
  min-height: 280px;
  padding: 16px 18px 28px;
  overflow-x: hidden;
  overflow-y: auto;
  box-sizing: border-box;
}
[data-editor-chrome="article-editor"][data-compact="true"] .ql-editor {
  min-height: 240px;
}
[data-editor-chrome="article-editor"] .ql-editor > * {
  max-width: 100%;
  box-sizing: border-box;
}
[data-editor-chrome="article-editor"] .ql-editor p,
[data-editor-chrome="article-editor"] .ql-editor li,
[data-editor-chrome="article-editor"] .ql-editor blockquote,
[data-editor-chrome="article-editor"] .ql-editor h1,
[data-editor-chrome="article-editor"] .ql-editor h2,
[data-editor-chrome="article-editor"] .ql-editor h3,
[data-editor-chrome="article-editor"] .ql-editor h4,
[data-editor-chrome="article-editor"] .ql-editor h5,
[data-editor-chrome="article-editor"] .ql-editor h6 {
  overflow-wrap: break-word;
  word-break: break-word;
}
[data-editor-chrome="article-editor"] .ql-editor p,
[data-editor-chrome="article-editor"] .ql-editor ul,
[data-editor-chrome="article-editor"] .ql-editor ol,
[data-editor-chrome="article-editor"] .ql-editor blockquote {
  margin: 0 0 16px;
}
[data-editor-chrome="article-editor"] .ql-editor p:empty {
  min-height: 1.5em;
}
[data-editor-chrome="article-editor"] .ql-editor img,
[data-editor-chrome="article-editor"] .ql-editor figure img {
  display: block;
  width: auto !important;
  max-width: min(660px, 100%) !important;
  height: auto;
  max-height: 55vh;
  object-fit: contain;
  object-position: center;
  margin: 12px auto 20px !important;
  border-radius: 16px;
  box-sizing: border-box;
  border: 1px solid var(--color-borderLight);
  background: var(--color-surfaceMuted);
}
[data-editor-chrome="article-editor"] .ql-editor figure {
  margin: 0 0 20px;
}
[data-editor-chrome="article-editor"] .ql-editor img + *,
[data-editor-chrome="article-editor"] .ql-editor figure + * {
  margin-top: 18px !important;
}
[data-editor-chrome="article-editor"] .ql-editor > *:last-child {
  margin-bottom: 0 !important;
}
@media (max-width: 767px) {
  /* Keep formatting controls below the selection menu on narrow viewports.
     Match the Android editor contract in articleEditorNativeHtml.ts. */
  [data-editor-chrome="article-editor"] .ql-toolbar.ql-snow {
    order: 2;
    border-bottom: 0;
    border-top: 1px solid var(--color-border);
    gap: 6px 8px;
    padding: 10px;
  }
  [data-editor-chrome="article-editor"] .ql-container.ql-snow {
    order: 1;
  }
  /* Keep the last line clear of the toolbar and native selection menu. */
  [data-editor-chrome="article-editor"] .ql-editor {
    padding-bottom: 72px;
  }
  [data-editor-chrome="article-editor"] .ql-toolbar.ql-snow .ql-formats {
    gap: 2px;
  }
  [data-editor-chrome="article-editor"] .ql-toolbar.ql-snow .ql-picker.ql-font,
  [data-editor-chrome="article-editor"] .ql-toolbar.ql-snow .ql-picker.ql-size,
  [data-editor-chrome="article-editor"] .ql-toolbar.ql-snow .ql-picker.ql-header {
    width: min(132px, 40vw);
  }
}
@media (max-width: 479px) {
  [data-editor-chrome="article-editor"] .ql-toolbar.ql-snow {
    padding: 8px;
  }
  [data-editor-chrome="article-editor"] .ql-toolbar.ql-snow .ql-formats:has(.ql-picker) {
    width: 100%;
  }
  [data-editor-chrome="article-editor"] .ql-toolbar.ql-snow .ql-picker.ql-font,
  [data-editor-chrome="article-editor"] .ql-toolbar.ql-snow .ql-picker.ql-size,
  [data-editor-chrome="article-editor"] .ql-toolbar.ql-snow .ql-picker.ql-header {
    width: min(132px, 100%);
  }
}
`

const ensureQuillThemeCss = () => {
  if (typeof document === 'undefined' || isTestEnv) return Promise.resolve()

  const existing = document.getElementById(QUILL_EDITOR_THEME_LINK_ID) as HTMLLinkElement | null
  if (existing) {
    if ((existing as any).dataset?.loaded === 'true') return Promise.resolve()
    if (quillCssLoadPromise) return quillCssLoadPromise
  }

  const link =
    existing ??
    (() => {
      const next = document.createElement('link')
      next.id = QUILL_EDITOR_THEME_LINK_ID
      next.rel = 'stylesheet'
      next.href = QUILL_EDITOR_THEME_HREF
      document.head.appendChild(next)
      return next
    })()

  quillCssLoadPromise = new Promise<void>((resolve, reject) => {
    const cleanup = () => {
      link.removeEventListener('load', handleLoad)
      link.removeEventListener('error', handleError)
    }
    const handleLoad = () => {
      cleanup()
      ;(link as any).dataset.loaded = 'true'
      quillCssLoadPromise = null
      resolve()
    }
    const handleError = () => {
      cleanup()
      quillCssLoadPromise = null
      reject(new Error('Failed to load Quill theme CSS'))
    }

    link.addEventListener('load', handleLoad, { once: true })
    link.addEventListener('error', handleError, { once: true })

    try {
      if ((link.sheet && (link.sheet as CSSStyleSheet).cssRules) || (link as any).dataset?.loaded === 'true') {
        cleanup()
        ;(link as any).dataset.loaded = 'true'
        quillCssLoadPromise = null
        resolve()
      }
    } catch {
      cleanup()
      ;(link as any).dataset.loaded = 'true'
      quillCssLoadPromise = null
      resolve()
    }
  })

  return quillCssLoadPromise
}

const loadQuill = () => {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('Quill is only available in the browser'))
  }

  const w = window as any
  if (w.Quill) return Promise.resolve(w.Quill)
  if (quillLoadPromise) return quillLoadPromise

  quillLoadPromise = Promise.all([ensureQuillThemeCss(), import('quill')])
    .then(([, mod]) => {
      const Quill = (mod as any)?.default ?? (mod as any)
      if (!Quill) throw new Error('Failed to load Quill module')
      try {
        ;(window as any).Quill = Quill
      } catch {
        // noop
      }
      return Quill
    })
    .catch((e) => {
      quillLoadPromise = null
      throw e
    })

  return quillLoadPromise
}

// Quill's ID attributor repeats an ID for each formatted run and can put
// it on a strong/em/link node. Keep one actual span target, not a series
// of duplicate IDs, without changing the visible text or other formats.
const installAnchorClipboard = (quill: any, clipboard: any, Delta: any) => {
  let reserved = new Set<string>()
  const withRetainedIds = (index: number, length: number, action: () => any) => {
    const previous = reserved
    reserved = new Set<string>()
    const before = quill.getContents(0, index)
    const after = quill.getContents(index + length, Math.max(0, quill.getLength() - index - length))
    for (const op of [...before.ops, ...after.ops]) {
      if (typeof op.attributes?.id === 'string') reserved.add(op.attributes.id)
    }
    try { return action() } finally { reserved = previous }
  }
  const convert = clipboard.convert.bind(clipboard)
  clipboard.convert = (...args: any[]) => {
    const delta = convert(...args)
    const counts = new Map<string, number>()
    for (const op of delta.ops) {
      const id = op.attributes?.id
      if (typeof id === 'string' && id) counts.set(id, (counts.get(id) ?? 0) + 1)
    }
    if (!counts.size) return delta
    const seen = new Set(reserved)
    const result = new Delta()
    for (const op of delta.ops) {
      const { id, ...attributes } = op.attributes ?? {}
      if (typeof id !== 'string' || !id) { result.push(op); continue }
      if (!seen.has(id)) {
        seen.add(id)
        if (counts.get(id) === 1 && !Object.keys(attributes).length &&
            typeof op.insert === 'string' && !op.insert.includes('\n')) {
          result.push(op)
          continue
        }
        result.insert('\u200b', { id })
      }
      // A repeated empty target adds no visible content; retain everything else.
      if (op.insert !== '\u200b') result.insert(op.insert, attributes)
    }
    return result
  }
  const pasteHtml = clipboard.dangerouslyPasteHTML.bind(clipboard)
  clipboard.dangerouslyPasteHTML = (...args: any[]) => typeof args[0] === 'number'
    ? withRetainedIds(args[0], 0, () => pasteHtml(...args)) : pasteHtml(...args)
  const paste = clipboard.onPaste.bind(clipboard)
  clipboard.onPaste = (range: { index: number; length: number }, data: unknown) =>
    withRetainedIds(range.index, range.length, () => paste(range, data))
  clipboard.addMatcher('span[id]', (node: HTMLElement, delta: any) => {
    const id = node.getAttribute('id')
    // Materialize an empty span or an outer anchor entirely covered by nested
    // anchors. Keep existing (including legacy) target IDs verbatim.
    return id && !delta.ops.some((op: any) => op.attributes?.id === id)
      ? new Delta().insert('\u200b', { id }).concat(delta) : delta
  })
}



const isEmptyBlockBreak = (node: HTMLElement) => {
  const parent = node.parentElement
  return !node.classList.contains('ql-softbreak') && parent &&
    /^(P|DIV|H[1-6]|LI|BLOCKQUOTE|PRE)$/.test(parent.tagName) &&
    Array.from(parent.childNodes).every(child => child === node ||
      (child.nodeType === Node.TEXT_NODE && !child.textContent?.trim()))
}

const QUILL_PICKER_ACCESSIBLE_NAMES: Record<string, string> = {
  'ql-font': 'Font',
  'ql-size': 'Text size',
  'ql-header': 'Heading level',
  'ql-color': 'Text color',
  'ql-background': 'Background color',
  'ql-align': 'Text alignment',
}
const presentationImageRegistrations = new WeakSet<object>()

const ensurePresentationImageRegistered = (Quill: any) => {
  if (presentationImageRegistrations.has(Quill)) return
  try {
    const Image = Quill.import('formats/image')
    class PresentationImage extends Image {
      static formats(image: HTMLImageElement) {
        const formats = { ...super.formats(image) }
        // #3434: keep generated alt out of Delta/history, so recreated images
        // receive a fresh fallback with presentation-only provenance.
        if (hasGeneratedImageAlt(image)) delete formats.alt
        return formats
      }

      format(name: string, value: unknown) {
        // Explicit formatting authors the value even if it equals the fallback.
        if (name === 'alt') clearGeneratedImageAlt(this.domNode)
        super.format(name, value)
      }

      html() {
        const image = this.domNode as HTMLImageElement
        if (!hasGeneratedImageAlt(image)) return image.outerHTML
        // Quill's clipboard exports HTML as well as Delta. Serialize a DOM clone
        // so internal copy/cut cannot turn presentation alt into article content.
        const clone = image.cloneNode(true) as HTMLImageElement
        clone.removeAttribute('alt')
        return clone.outerHTML
      }
    }
    Quill.register('formats/image', PresentationImage, true)
    presentationImageRegistrations.add(Quill)
  } catch (e) {
    void e
  }
}

export const applyQuillAccessibility = (
  quill: QuillInstance | null,
  toolbar: HTMLElement | null,
  fallbackImageAlt = i18nT('shared:components.article.articleEditorUiHelpers.izobrazhenie_a7123dea'),
): void => {
  toolbar?.querySelectorAll<HTMLElement>('.ql-picker-label').forEach((pickerLabel) => {
    if (pickerLabel.getAttribute('aria-label') || pickerLabel.getAttribute('aria-labelledby')) return
    const picker = pickerLabel.closest('.ql-picker')
    const accessibleName = Object.entries(QUILL_PICKER_ACCESSIBLE_NAMES).find(([className]) =>
      picker?.classList.contains(className),
    )?.[1]
    if (accessibleName) pickerLabel.setAttribute('aria-label', accessibleName)
  })

  quill?.root?.querySelectorAll?.('img')?.forEach?.((image: HTMLImageElement) => {
    // Only untouched fallbacks generated for this node are app-owned. Existing
    // or subsequently edited alt text remains author/editorial content.
    if (image.hasAttribute('alt') && !hasGeneratedImageAlt(image)) return
    setGeneratedImageAlt(image, fallbackImageAlt)
  })
}

const QuillEditorWeb = forwardRef(function QuillEditorWeb(props: Props, ref: any) {
  const { theme, value, onChange, placeholder, style, editorChromeAttrs } = props
  const containerRef = useRef<HTMLDivElement | null>(null)
  const quillRef = useRef<QuillInstance | null>(null)
  const [surface, setSurface] = useState<HTMLElement | 'failed' | null>(null)
  const lastHtmlRef = useRef<string>('')
  const lastContentRef = useRef<string>('')
  const isApplyingValueRef = useRef(false)
  const onChangeRef = useRef<Props['onChange']>(onChange)
  const initialValueRef = useRef<string>(typeof value === 'string' ? value : '')
  const placeholderRef = useRef(placeholder)
  placeholderRef.current = placeholder
  const fallbackImageAlt = i18nT('shared:components.article.articleEditorUiHelpers.izobrazhenie_a7123dea')

  const modules = useMemo(() => props.modules ?? {}, [props.modules])
  const shellStyle = useMemo(() => StyleSheet.flatten(style) ?? {}, [style])

  useEffect(() => {
    onChangeRef.current = onChange
  }, [onChange])

  useEffect(() => {
    if (typeof document === 'undefined') return

    let styleEl = document.getElementById(QUILL_EDITOR_WEB_STYLES_ID) as HTMLStyleElement | null
    if (!styleEl) {
      styleEl = document.createElement('style')
      styleEl.id = QUILL_EDITOR_WEB_STYLES_ID
      styleEl.textContent = ARTICLE_EDITOR_QUILL_WEB_CSS
      document.head.appendChild(styleEl)
    }
  }, [])

  useEffect(() => {
    if (!containerRef.current) return

    let cancelled = false
    const containerEl = containerRef.current
    const parent = containerEl.parentElement

    try {
      containerEl.innerHTML = ''
    } catch (e) {
      void e
    }

    if (quillRef.current) return

    setSurface(null)
    let quillInstance: any | null = null
    let toolbarEl: HTMLElement | null = null
    let onTextChange: ((delta: unknown, _oldDelta: unknown, source: unknown) => void) | null = null

    loadQuill()
      .then((Quill) => {
        if (cancelled) return
        // Editing without these formats can silently erase existing anchors
        // and authored breaks on a successful clipboard import. Do not mount
        // or publish an editable, incomplete document in that runtime.
        if (!ensureArticleQuillFormats(Quill)) throw new Error('Article structure formats unavailable')
        ensurePresentationImageRegistered(Quill)

        const quill = new Quill(containerEl, {
          theme: theme ?? 'snow',
          // Do not expose an active surface until the runtime's actual
          // structure and clipboard registries have been verified.
          readOnly: true,
          modules,
          placeholder: placeholderRef.current,
        })

        quillInstance = quill
        const toolbarModule = quill.getModule?.('toolbar')
        const toolbar = toolbarModule?.container
        toolbarEl = toolbar instanceof HTMLElement ? toolbar : null

        const clipboard = quill.getModule?.('clipboard')
        const Delta = Quill.import('delta')
        if (quill.scroll?.query?.('id') !== Quill.import('formats/id') ||
            quill.scroll?.query?.('softbreak') !== Quill.import('formats/softbreak') ||
            typeof quill.enable !== 'function' ||
            typeof Delta !== 'function' || typeof clipboard?.addMatcher !== 'function') {
          throw new Error('Article structure clipboard unavailable')
        }
        installAnchorClipboard(quill, clipboard, Delta)
        clipboard.addMatcher('BR', (node: HTMLElement, delta: any) => isEmptyBlockBreak(node)
          ? delta
          : new Delta().insert({ softbreak: true }))

        // Strip base64 data-URI images from clipboard/drop content.
        // Our custom handlers in ArticleEditor upload images to S3 and insert
        // the real URL; Quill's default clipboard would insert base64 inline.
        try {
          const clipboard = quill.getModule?.('clipboard')
          if (clipboard && typeof clipboard.addMatcher === 'function') {
            clipboard.addMatcher('IMG', (node: HTMLElement, delta: any) => {
              const src = node.getAttribute?.('src') ?? ''
              if (src.startsWith('data:')) {
                // Return empty delta to suppress the base64 image
                const Delta = quill.constructor?.import?.('delta') ?? quill.import?.('delta')
                if (Delta) return new Delta()
                return { ops: [] }
              }
              return delta
            })
          }
        } catch (e) {
          void e
        }

        // Disable Quill's default uploader module to prevent it from intercepting
        // drop events. Our custom drop handler in ArticleEditor handles S3 uploads.
        try {
          const uploader = quill.getModule?.('uploader')
          if (uploader) {
            // Remove the uploader's drop handler if it exists
            if (typeof uploader.onDrop === 'function') {
              quill.root.removeEventListener('drop', uploader.onDrop)
            }
          }
        } catch (e) {
          void e
        }

        const initial = initialValueRef.current
        lastHtmlRef.current = initial
        try {
          quill.clipboard?.dangerouslyPasteHTML?.(preserveArticleStructure(initial), 'silent')
        } catch {
          try {
            // #3262: запасная ветка минует разбор Quill — в DOM только рубеж.
            quill.root.innerHTML = toInertHtml(initial)
          } catch (e) {
            void e
          }
        }
        applyQuillAccessibility(quill, toolbarEl)
        lastContentRef.current = serializeQuillContent(quill.root)

        onTextChange = (delta: unknown, _oldDelta: unknown, source: unknown) => {
          if (isApplyingValueRef.current) return
          applyQuillAccessibility(quill, toolbarEl)
          const html = serializeQuillContent(quill.root)
          if (html === lastContentRef.current) return
          lastContentRef.current = html
          lastHtmlRef.current = html
          onChangeRef.current?.(html, delta, source)
        }

        quill.on('text-change', onTextChange)
        quill.enable(true)
        quillRef.current = quill
        setSurface(quill.root)
      })
      .catch(() => {
        if (cancelled) return
        quillRef.current = null
        try {
          if (onTextChange) quillInstance?.off?.('text-change', onTextChange)
          quillInstance?.disable?.()
        } catch {
          // An incompatible runtime is still retired below.
        }
        if (toolbarEl?.parentElement === parent) toolbarEl?.remove()
        containerEl.innerHTML = ''
        setSurface('failed')
      })

    return () => {
      cancelled = true
      const q = quillInstance
      const handler = onTextChange
      if (q && handler) {
        try {
          q.off('text-change', handler)
        } catch (e) {
          void e
        }
      }
      quillRef.current = null

      if (toolbarEl && parent && toolbarEl.parentElement === parent) {
        try {
          parent.removeChild(toolbarEl)
        } catch (err) {
          void err
        }
      }

      try {
        containerEl.innerHTML = ''
      } catch (err) {
        void err
      }
    }
  }, [modules, theme])

  useEffect(() => {
    const quill = quillRef.current
    if (!quill?.root) return
    quill.root.setAttribute('data-placeholder', placeholder ?? '')
    applyQuillAccessibility(quill, null, fallbackImageAlt)
  }, [placeholder, fallbackImageAlt])

  useEffect(() => {
    const quill = quillRef.current
    if (!quill) return
    const raw = typeof value === 'string' ? value : ''
    // Skip reparsing unchanged echoed HTML on every keystroke.
    if (raw === lastHtmlRef.current || raw === lastContentRef.current) return
    const next = preserveArticleStructure(raw)
    if (next === lastHtmlRef.current) return

    isApplyingValueRef.current = true
    try {
      const sel = quill.getSelection?.(true) ?? null
      // Replace editor contents atomically to avoid duplicating HTML on repeated external syncs.
      if (typeof quill.setContents === 'function' && quill.clipboard?.convert) {
        const delta = quill.clipboard.convert({ html: next })
        quill.setContents(delta, 'silent')
      } else {
        quill.setText?.('', 'silent')
        quill.clipboard?.dangerouslyPasteHTML?.(0, next, 'silent')
      }
      if (sel) {
        try {
          quill.setSelection(sel, 'silent')
        } catch (e) {
          void e
        }
      }
      lastHtmlRef.current = next
      applyQuillAccessibility(quill, null)
      lastContentRef.current = serializeQuillContent(quill.root)
    } catch {
      try {
        quill.root.innerHTML = toInertHtml(raw)
        lastHtmlRef.current = next
        applyQuillAccessibility(quill, null)
        lastContentRef.current = serializeQuillContent(quill.root)
      } catch (e) {
        void e
      }
    } finally {
      isApplyingValueRef.current = false
    }
  }, [value])

  useImperativeHandle(ref, () => ({
    getEditor: () => quillRef.current,
    isUnavailable: () => surface === 'failed',
  }), [surface])

  return (
    <div
      data-editor-chrome="article-editor"
      data-compact={editorChromeAttrs?.compact ? 'true' : 'false'}
      data-fullscreen={editorChromeAttrs?.fullscreen ? 'true' : 'false'}
      style={shellStyle}
    >
      <div ref={containerRef} style={{ width: '100%', minHeight: 0 }} />
      {surface === 'failed' ? (
        <>
          <div role="alert" style={{ padding: 8, color: DESIGN_TOKENS.colors.error, fontSize: 12 }}>
            {i18nT('shared:components.article.QuillEditor.ne_udalos_zagruzit_redaktor_poprobuyte_obnov_cb848670')}
          </div>
          {/* Read-only preview is not a .ql-editor or persistence source. The
              owning editor keeps its original HTML and may offer source mode. */}
          <div data-editor-unavailable="true" contentEditable={false} inert
            dangerouslySetInnerHTML={inertMarkup(toInertHtml(typeof value === 'string' ? value : ''))} />
        </>
      ) : null}
    </div>
  )
})

export default QuillEditorWeb
