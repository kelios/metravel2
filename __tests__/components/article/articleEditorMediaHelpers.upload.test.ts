import { uploadImage } from '@/api/misc'
import {
  insertImageIntoEditor,
  uploadImageAndInsert,
} from '@/components/article/articleEditorMediaHelpers'

jest.mock('@/api/misc', () => ({ uploadImage: jest.fn() }))
jest.mock('@/utils/webImageUpload', () => ({
  prepareWebImageFileForUpload: jest.fn(async (file) => file),
}))
jest.mock('@/utils/mediaUrl', () => ({ normalizeMediaUrl: (url: string) => url }))
jest.mock('@/utils/toast', () => ({ showToast: jest.fn() }))

const url = 'https://example.com/image.jpg'
const dimensions = { width: 100, height: 100 }

function fixture() {
  let text = 'ABCDE'
  let isCurrent = true
  let onEditorChange: ((event: string, value: unknown) => void) | undefined
  let selection: { index: number; length: number } | null = { index: 1, length: 2 }
  const editor = {
    root: { get innerHTML() { return text } },
    on: jest.fn((_event: string, handler: typeof onEditorChange) => { onEditorChange = handler }),
    off: jest.fn(() => { onEditorChange = undefined }),
    getLength: () => text.length + 1,
    getSelection: () => selection,
    setSelection: (index: number | { index: number; length: number }, length?: number | string) => {
      selection = typeof index === 'number' ? { index, length: Number(length) || 0 } : index
    },
    deleteText: jest.fn((index: number, length: number) => {
      text = text.slice(0, index) + text.slice(index + length)
    }),
    clipboard: {
      dangerouslyPasteHTML: jest.fn((index: number) => {
        text = text.slice(0, index) + '[IMG]' + text.slice(index)
      }),
    },
  }
  let resolveUpload!: (result: { url: string }) => void
  ;(uploadImage as jest.Mock).mockImplementationOnce(() => new Promise(resolve => {
    resolveUpload = resolve
  }))
  const fireChange = jest.fn()
  const insertImage = (_url: string, _dimensions?: typeof dimensions | null, selection?: { index: number; length: number }) => insertImageIntoEditor({ editor, url, dimensions, selection, fireChange })
  const run = uploadImageAndInsert({
    file: {} as File,
    idTravel: 'synthetic',
    isAuthenticated: true,
    setIsImageUploading: jest.fn(),
    getEditor: () => editor,
    insertImage,
    readDimensions: async () => dimensions,
    isCurrent: () => isCurrent,
  })
  return {
    editor, fireChange, run,
    resolve: async () => {
      await Promise.resolve()
      resolveUpload({ url })
      await run
    },
    typePrefix: () => { text = 'xyz' + text; selection = { index: 3, length: 0 } },
    select: (next: typeof selection) => {
      selection = next
      onEditorChange?.('selection-change', next)
    },
    cancel: () => { isCurrent = false },
    text: () => text,
  }
}

describe('delayed article image upload', () => {
  it('preserves new text and inserts at the live caret instead of deleting the stale range', async () => {
    const f = fixture()
    f.typePrefix()
    await f.resolve()
    expect(f.text()).toBe('xyz[IMG]ABCDE')
    expect(f.editor.deleteText).not.toHaveBeenCalled()
    expect(f.fireChange).toHaveBeenLastCalledWith('xyz[IMG]ABCDE', { index: 4, length: 0 })
  })

  it('does not replace a different selection made during upload', async () => {
    const f = fixture()
    f.select({ index: 3, length: 1 })
    await f.resolve()
    expect(f.text()).toBe('ABC[IMG]DE')
    expect(f.editor.deleteText).not.toHaveBeenCalled()
  })

  it('does not replace the old range after the user moves the selection and blurs', async () => {
    const f = fixture()
    f.select({ index: 3, length: 1 })
    f.select(null)
    await f.resolve()
    expect(f.text()).toBe('ABCDE[IMG]')
    expect(f.editor.deleteText).not.toHaveBeenCalled()
  })

  it('discards a pending upload after the article identity changes', async () => {
    const f = fixture()
    // Let the request reach its pending network state before changing owner.
    await Promise.resolve()
    f.cancel()
    await f.resolve()
    expect(f.text()).toBe('ABCDE')
    expect(f.fireChange).not.toHaveBeenCalled()
    expect(f.editor.off).toHaveBeenCalledWith('editor-change', expect.any(Function))
  })

  it('retains the deliberate original range after ordinary picker blur', async () => {
    const f = fixture()
    f.select(null)
    await f.resolve()
    expect(f.text()).toBe('A[IMG]DE')
  })

  it('retains the deliberate original replacement when nothing changed', async () => {
    const f = fixture()
    await f.resolve()
    expect(f.text()).toBe('A[IMG]DE')
    expect(f.editor.deleteText).toHaveBeenCalledWith(1, 2, 'user')
  })
})
