
import type { Dispatch, SetStateAction } from 'react'
import { normalizeAnchorId, normalizeHtmlForQuill } from '@/utils/htmlUtils'
import type { ArticleEditorSelection } from './articleEditor.types'
import { translate as i18nT } from '@/i18n'
import { showToast } from '@/utils/toast'
import { sanitizeArticleEditorHtml } from '@/utils/articleEditorSanitize'
import { HEADING_ID_ATTRIBUTE, preserveArticleStructure, restoreHeadingIds, restoreInlineBreaks } from './articleEditorQuillStructure'
import { ARTICLE_BLOCK_CLASS, extractArticleBlocks, hasAllArticleBlocks } from './articleEditorStructuralBlock'

const generatedImageAlts = new WeakMap<HTMLImageElement, string>()

export const hasGeneratedImageAlt = (image: HTMLImageElement): boolean => {
  const generated = generatedImageAlts.get(image)
  if (generated == null) return false
  if (image.getAttribute('alt') === generated) return true
  // Once the author changes it, returning to the same text is still editorial.
  generatedImageAlts.delete(image)
  return false
}

export const setGeneratedImageAlt = (image: HTMLImageElement, alt: string): void => {
  image.setAttribute('alt', alt)
  generatedImageAlts.set(image, alt)
}

export const clearGeneratedImageAlt = (image: HTMLImageElement): void => {
  generatedImageAlts.delete(image)
}

const inlineAnchorGroups = (root: HTMLElement) => {
  const groups = new Map<string, Element[]>()
  root.querySelectorAll('span[id],strong[id],b[id],em[id],i[id],u[id],s[id],a[id],code[id],sub[id],sup[id]').forEach(node => {
    const id = node.getAttribute('id')
    if (!id) return
    const group = groups.get(id) ?? []
    group.push(node)
    groups.set(id, group)
  })
  return Array.from(groups.entries()).filter(([, nodes]) => nodes.length > 1 || nodes[0].tagName !== 'SPAN')
}

// A later partial selection-format can split a previously plain ID span.
// Export one stable target ahead of the first run, never discard rich text.
const normalizeExportedAnchors = (root: HTMLElement) => {
  for (const [id, nodes] of inlineAnchorGroups(root)) {
    const anchor = root.ownerDocument.createElement('span')
    anchor.setAttribute('id', id)
    anchor.textContent = '\u200b'
    nodes[0].parentNode?.insertBefore(anchor, nodes[0])
    nodes.forEach(node => node.removeAttribute('id'))
  }
}

// Export the editor DOM without its presentation-only image labels. Quill
// callbacks, toolbar helpers and HTML/manual-save reads share this boundary.
export const serializeQuillContent = (root: HTMLElement | null | undefined): string => {
  if (!root) return ''
  const html = restoreInlineBreaks(String(root.innerHTML ?? ''))
  if (typeof root.querySelectorAll !== 'function') return html
  const images = Array.from(root.querySelectorAll<HTMLImageElement>('img'))
  const generated = images.map(hasGeneratedImageAlt)
  const hasStructure = root.querySelector(`.${ARTICLE_BLOCK_CLASS},[${HEADING_ID_ATTRIBUTE}]`) !== null
  if (!hasStructure && !generated.includes(true) && !inlineAnchorGroups(root).length) return html
  const clone = root.cloneNode(true) as HTMLElement
  const cloneImages = clone.querySelectorAll('img')
  generated.forEach((isGenerated, index) => {
    if (isGenerated) cloneImages[index]?.removeAttribute('alt')
  })
  const restoreBlocks = extractArticleBlocks(root, clone)
  normalizeExportedAnchors(clone)
  restoreHeadingIds(clone)
  return restoreBlocks(restoreInlineBreaks(clone.innerHTML))
}


type EditorGetter = () => any

type FireChange = (
  val: string,
  selection?: ArticleEditorSelection | null,
  markUserEdited?: boolean,
) => void

export const hasQuillRenderableContent = (editor: any): boolean => {
  if (!editor) return false

  const text = typeof editor.getText === 'function' ? String(editor.getText() ?? '') : ''
  if (text.replace(/\s+/g, '').length > 0) return true

  const html = String(editor.root?.innerHTML ?? '')
  return /<(?:img|iframe|video|audio|source|figure|table|hr)\b/i.test(html) || html.includes(ARTICLE_BLOCK_CLASS) || /\sid\s*=/i.test(html)
}

export const resolveEditorSelection = (
  editor: any,
  lastSelection: ArticleEditorSelection | null,
): ArticleEditorSelection => {
  if (!editor) return { index: 0, length: 0 }
  try {
    const direct = typeof editor.getSelection === 'function' ? editor.getSelection(true) : null
    if (direct && typeof direct.index === 'number') return direct
  } catch {
    // noop
  }

  if (lastSelection) return lastSelection
  return { index: editor.getLength?.() ?? 0, length: 0 }
}

export const rememberSelectionFromEditor = (
  getEditor: EditorGetter,
  setStoredRange: (selection: ArticleEditorSelection | null) => void,
) => {
  try {
    const editor = getEditor()
    if (editor && typeof editor.focus === 'function') editor.focus()
    const selection =
      (editor && typeof editor.getSelection === 'function'
        ? (() => {
            try {
              return editor.getSelection(true)
            } catch {
              return editor.getSelection()
            }
          })()
        : null) ?? null
    setStoredRange(selection)
    return selection
  } catch {
    setStoredRange(null)
    return null
  }
}

export const insertAnchorIntoEditor = ({
  getEditor,
  idRaw,
  storedRange,
  onClearStoredRange,
  lastSelection,
  fireChange,
}: {
  getEditor: EditorGetter
  idRaw: string
  storedRange: ArticleEditorSelection | null
  onClearStoredRange: () => void
  lastSelection: ArticleEditorSelection | null
  fireChange: FireChange
}) => {
  const editor = getEditor()
  if (!editor) return
  const id = normalizeAnchorId(idRaw)
  if (!id) {
    void showToast({
      type: 'info',
      text1: i18nT('shared:components.article.articleEditorQuillHelpers.yakor_0529bf09'),
      text2: i18nT('shared:components.article.articleEditorQuillHelpers.vvedite_korrektnyy_identifikator_naprimer_da_a2375a98'),
      position: 'bottom',
    })
    return
  }

  try {
    if (typeof editor.focus === 'function') editor.focus()
  } catch {
    // noop
  }

  const range = storedRange || resolveEditorSelection(editor, lastSelection)
  const anchorError = () => {
    void showToast({ type: 'error', text1: i18nT('shared:components.article.articleEditorQuillHelpers.yakor_0529bf09'),
      text2: i18nT('common:feedback.actionError'), position: 'bottom' })
  }
  const hasTarget = () => typeof editor.root?.querySelectorAll === 'function' &&
    Array.from(editor.root.querySelectorAll(`[id],[${HEADING_ID_ATTRIBUTE}]`) as NodeListOf<HTMLElement>)
      .some(node => node.getAttribute('id') === id || node.getAttribute(HEADING_ID_ATTRIBUTE) === id)
  if (hasTarget() || (typeof editor.scroll?.query === 'function' && !editor.scroll.query('id'))) {
    anchorError(); return
  }
  try {
    let nextIndex: number
    if (range.length > 0) {
      const selectedOps = editor.getContents?.(range.index, range.length)?.ops
      const plain = typeof editor.formatText === 'function' && selectedOps?.length === 1 && typeof selectedOps[0].insert === 'string' &&
        !selectedOps[0].insert.includes('\n') && !Object.keys(selectedOps[0].attributes ?? {}).length
      if (plain) {
        editor.formatText(range.index, range.length, 'id', id, 'user')
        nextIndex = range.index + range.length
      } else {
        // Preserve the original rich Delta, including inline BREAK embeds,
        // styling and existing anchors. Never replace it with getText().
        editor.clipboard.dangerouslyPasteHTML(range.index, `<span id="${id}">&#8203;</span>`, 'user')
        nextIndex = range.index + 1 + range.length
      }
    } else {
      const tokenText = `[#${id}]`
      const htmlSnippet = `<span id="${id}">${tokenText}</span>`
      editor.clipboard.dangerouslyPasteHTML(range.index, htmlSnippet, 'user')
      nextIndex = range.index + tokenText.length
    }
    if (typeof editor.root?.querySelectorAll === 'function' && !hasTarget()) { anchorError(); return }
    editor.setSelection(nextIndex, 0, 'silent')
    onClearStoredRange()
    fireChange(serializeQuillContent(editor.root), { index: nextIndex, length: 0 })
  } catch {
    anchorError()
  }
}

export const applyLinkToEditorSelection = ({
  editor,
  urlRaw,
  storedRange,
  lastSelection,
  onClearStoredState,
  fireChange,
}: {
  editor: any
  urlRaw: string
  storedRange: ArticleEditorSelection | null
  lastSelection: ArticleEditorSelection | null
  onClearStoredState: () => void
  fireChange: FireChange
}) => {
  const url = String(urlRaw ?? '').trim()

  if (!editor) return

  try {
    if (typeof editor.focus === 'function') editor.focus()
  } catch {
    // noop
  }

  const range = storedRange || resolveEditorSelection(editor, lastSelection)
  const safeRange = range ?? { index: 0, length: 0 }

  try {
    editor.setSelection(safeRange, 'silent')
  } catch {
    // noop
  }

  try {
    if (url) {
      if (safeRange.length > 0) {
        if (typeof editor.formatText === 'function') {
          editor.formatText(safeRange.index, safeRange.length, 'link', url, 'user')
        } else {
          editor.format('link', url, 'user')
        }
      } else if (typeof editor.insertText === 'function') {
        editor.insertText(safeRange.index, url, { link: url }, 'user')
        editor.setSelection(safeRange.index + url.length, 0, 'silent')
      } else {
        editor.format('link', url, 'user')
      }
    } else if (safeRange.length > 0 && typeof editor.formatText === 'function') {
      editor.formatText(safeRange.index, safeRange.length, 'link', false, 'user')
    } else {
      editor.format('link', false, 'user')
    }

    onClearStoredState()
    const nextIndex = url
      ? (safeRange.length > 0 ? safeRange.index + safeRange.length : safeRange.index + url.length)
      : safeRange.index + safeRange.length
    fireChange(editor.root.innerHTML, { index: nextIndex, length: 0 })
  } catch {
    // noop
  }
}

export const clearFormattingPreservingEmbeds = ({
  editor,
  fireChange,
}: {
  editor: any
  fireChange: FireChange
}) => {
  if (!editor) return

  const selection = editor.getSelection?.() || { index: 0, length: editor.getLength?.() ?? 0 }
  const inlineFormats = [
    'bold',
    'italic',
    'underline',
    'strike',
    'link',
    'color',
    'background',
    'font',
    'size',
    'script',
  ]
  const lineFormats = ['header', 'list', 'align', 'blockquote', 'indent', 'direction', 'code-block']

  if (!selection.length || selection.length <= 0) {
    const formats = editor.getFormat?.(selection) ?? {}
    Object.keys(formats).forEach((formatName) => {
      try {
        editor.format?.(formatName, false, 'user')
      } catch {
        // noop
      }
    })
    fireChange(editor.root.innerHTML)
    return
  }

  const contents = editor.getContents?.(selection.index, selection.length)
  const ops = Array.isArray(contents?.ops) ? contents.ops : null

  if (!ops) {
    editor.removeFormat?.(selection.index, selection.length, 'user')
    fireChange(editor.root.innerHTML)
    return
  }

  let offset = selection.index
  ops.forEach((op: any) => {
    const insert = op?.insert
    if (typeof insert === 'string') {
      const textLength = insert.length
      if (textLength > 0) {
        inlineFormats.forEach((formatName) => {
          try {
            editor.formatText?.(offset, textLength, formatName, false, 'user')
          } catch {
            // noop
          }
        })
        lineFormats.forEach((formatName) => {
          try {
            editor.formatLine?.(offset, textLength, formatName, false, 'user')
          } catch {
            // noop
          }
        })
      }
      offset += textLength
      return
    }

    offset += 1
  })

  fireChange(editor.root.innerHTML)
}

export const buildHtmlModeToggleHandler = ({
  rememberSelection,
  showHtml,
  getEditorHtml,
  html,
  fireChange,
  requestQuillLoad,
  setShowHtml,
}: {
  rememberSelection: () => ArticleEditorSelection | null
  showHtml: boolean
  getEditorHtml: () => string
  html: string
  fireChange: FireChange
  requestQuillLoad: () => void
  setShowHtml: Dispatch<SetStateAction<boolean>>
}) => {
  rememberSelection()

  if (!showHtml) {
    try {
      const currentFromQuill = getEditorHtml()
      if (currentFromQuill) {
        fireChange(currentFromQuill, undefined, false)
      }
    } catch {
      // noop
    }
  }

  if (showHtml) {
    const currentRaw = typeof html === 'string' ? html : ''
    const normalized = normalizeHtmlForQuill(currentRaw)
    if (normalized !== currentRaw) {
      fireChange(normalized)
    }
    if (normalized.trim().length > 0) requestQuillLoad()
  }

  setShowHtml((v) => !v)
}

export const ensureQuillContent = ({
  editor,
  html,
  remountQuill,
}: {
  editor: any
  html: string
  remountQuill: () => void
}) => {
  if (!editor) return

  editor.update?.('silent')
  editor.scroll?.update?.('silent')

  const nextHtml = typeof html === 'string' ? html : ''
  if (nextHtml.trim().length === 0) return

  if (hasQuillRenderableContent(editor)) return
  // Quill's empty paragraph is intentional content; remounting discards Undo.
  if (!sanitizeArticleEditorHtml(nextHtml)) return

  try {
    editor.setText?.('', 'silent')
    editor.clipboard?.dangerouslyPasteHTML?.(0, preserveArticleStructure(nextHtml), 'silent')
    editor.setSelection?.(0, 0, 'silent')
  } catch {
    // noop
  }

  try {
    if (!hasQuillRenderableContent(editor) ||
        (typeof editor.root?.querySelectorAll === 'function' && !hasAllArticleBlocks(editor.root, nextHtml))) remountQuill()
  } catch {
    remountQuill()
  }
}

export const handleQuillHtmlChange = ({
  val,
  source,
  currentHtml,
  fireChange,
}: {
  val: string
  source: unknown
  currentHtml: string
  fireChange: FireChange
}) => {
  const next = typeof val === 'string' ? val : ''
  const local = typeof currentHtml === 'string' ? currentHtml : ''

  if (source !== 'user' && next.trim().length === 0 && local.trim().length > 0) return

  fireChange(next, undefined, source === 'user')
}
