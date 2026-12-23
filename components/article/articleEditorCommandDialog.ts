export type EditorRange = { index: number; length: number }
export type HtmlRange = { start: number; end: number }

type VisualEditor = {
  root?: { innerHTML?: string }
  getLength?: () => number
  setSelection?: (range: EditorRange, source: string) => void
  focus?: () => void
}
type VisualTarget = {
  mode: 'visual'
  editor: VisualEditor
  range: EditorRange
  source: string
}
type HtmlTarget = {
  mode: 'html'
  range: HtmlRange
  source: string
}
export type OpenEditorCommandDialog = {
  id: number
  editorGeneration: number
  documentHtml: string
  value: string
} & ({ kind: 'anchor'; target: VisualTarget | HtmlTarget } | { kind: 'link'; target: VisualTarget })
export type EditorCommandDialog = { kind: 'closed' } | OpenEditorCommandDialog
export const CLOSED_EDITOR_COMMAND_DIALOG: EditorCommandDialog = { kind: 'closed' }

export function captureVisualTarget(editor: VisualEditor | null, range: EditorRange | null): VisualTarget | null {
  if (!editor || !range || !Number.isSafeInteger(range.index) || !Number.isSafeInteger(range.length) ||
      range.index < 0 || range.length < 0) return null
  const length = editor.getLength?.()
  if (typeof length !== 'number' || !Number.isSafeInteger(length) || range.index + range.length > length) return null
  return { mode: 'visual', editor, range: { ...range }, source: String(editor.root?.innerHTML ?? '') }
}

export function captureHtmlTarget(source: string, range: HtmlRange): HtmlTarget {
  const start = Math.max(0, Math.min(Number.isSafeInteger(range.start) ? range.start : 0, source.length))
  const end = Math.max(0, Math.min(Number.isSafeInteger(range.end) ? range.end : 0, source.length))
  return { mode: 'html', range: { start, end }, source }
}

/** No fallback to a different editor or to a later selection/content. */
export function isCommandDialogCurrent(dialog: OpenEditorCommandDialog, current: {
  editorGeneration: number
  editor: VisualEditor | null
  sourceHtml: string
  showHtml: boolean
}): boolean {
  if (dialog.editorGeneration !== current.editorGeneration || dialog.documentHtml !== current.sourceHtml) return false
  if (dialog.target.mode === 'html') {
    return current.showHtml && current.sourceHtml === dialog.target.source
  }
  return !current.showHtml && current.editor === dialog.target.editor &&
    current.editor?.root?.innerHTML === dialog.target.source &&
    !!captureVisualTarget(current.editor, dialog.target.range)
}
