import {
  captureHtmlTarget, captureVisualTarget, isCommandDialogCurrent,
  type OpenEditorCommandDialog,
} from '@/components/article/articleEditorCommandDialog'

const editor = () => ({ root: { innerHTML: 'hello world' }, getLength: () => 11 })

describe('editor dialog command target #5219', () => {
  it('captures immutable selection and rejects invalid range or a replacement editor', () => {
    const currentEditor = editor()
    const range = { index: 6, length: 5 }
    const target = captureVisualTarget(currentEditor, range)!
    const command: OpenEditorCommandDialog = { kind: 'link', id: 1, editorGeneration: 3, documentHtml: '', value: 'https://example.test', target }
    const current = { editorGeneration: 3, editor: currentEditor, sourceHtml: '', showHtml: false }
    range.index = 0
    expect(target.range).toEqual({ index: 6, length: 5 })
    expect(isCommandDialogCurrent(command, current)).toBe(true)
    expect(isCommandDialogCurrent(command, { ...current, editor: editor() })).toBe(false)
    expect(isCommandDialogCurrent(command, { ...current, editorGeneration: 4 })).toBe(false)
    expect(isCommandDialogCurrent(command, { ...current, sourceHtml: 'new document' })).toBe(false)
    expect(isCommandDialogCurrent(command, { ...current, showHtml: true })).toBe(false)
    currentEditor.root.innerHTML = 'other world'
    expect(isCommandDialogCurrent(command, current)).toBe(false)
    expect(captureVisualTarget(currentEditor, { index: 8, length: 5 })).toBeNull()
    expect(captureVisualTarget(currentEditor, { index: -1, length: 0 })).toBeNull()
  })
  it('HTML anchor can use only its exact original authored source and captured range', () => {
    const command: OpenEditorCommandDialog = {
      kind: 'anchor', id: 2, editorGeneration: 4, documentHtml: 'hello world', value: 'day-3',
      target: captureHtmlTarget('hello world', { start: 6, end: 100 }),
    }
    const current = { editorGeneration: 4, editor: null, sourceHtml: 'hello world', showHtml: true }
    expect(command.target.range).toEqual({ start: 6, end: 11 })
    expect(isCommandDialogCurrent(command, current)).toBe(true)
    expect(isCommandDialogCurrent(command, { ...current, sourceHtml: 'hello earth' })).toBe(false)
    expect(isCommandDialogCurrent(command, { ...current, showHtml: false })).toBe(false)
  })
})
