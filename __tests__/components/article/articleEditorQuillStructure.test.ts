import { runInContext, createContext } from 'node:vm'
import { QUILL_JS } from '@/utils/quillInlineAsset'
import { ensureArticleQuillFormats, preserveArticleStructure, restoreInlineBreaks } from '@/components/article/articleEditorQuillStructure'

const quillContext = createContext({
  self: globalThis,
  window: globalThis,
  document,
  Node: window.Node,
  Element: window.Element,
  HTMLElement: window.HTMLElement,
  Text: window.Text,
  DocumentFragment: window.DocumentFragment,
  MutationObserver: window.MutationObserver,
  DOMParser: window.DOMParser,
  getComputedStyle,
  Range,
  navigator,
  exports: undefined,
  module: undefined,
  define: undefined,
})
runInContext(QUILL_JS, quillContext)
const Quill = (globalThis as { Quill?: { import?: (name: string) => any } }).Quill
if (typeof Quill?.import !== 'function') {
  throw new Error('bundled Quill did not register on the test window')
}

function mountQuill(html: string) {
  document.body.innerHTML = '<div id="editor"></div>'
  ensureArticleQuillFormats(Quill)
  const quill = new Quill('#editor', { theme: 'snow' })
  quill.clipboard.dangerouslyPasteHTML(preserveArticleStructure(html), 'silent')
  return quill
}

describe('web quill structure round-trip', () => {
  it('keeps an anchor id, an inline break, and paragraph boundaries after one text edit', () => {
    const quill = mountQuill('<p>A &amp; B</p><p>C<br/>D <span id="day-2">word</span></p>')
    expect(quill.root.querySelectorAll('p')).toHaveLength(2)
    expect(quill.root.querySelector('#day-2')?.textContent).toBe('word')
    expect(quill.root.innerHTML).toContain('ql-softbreak')
    quill.insertText(quill.getLength() - 1, '!', 'user')
    const html = restoreInlineBreaks(quill.root.innerHTML)
    expect(quill.root.querySelectorAll('p')).toHaveLength(2)
    expect(html).toContain('id="day-2"')
    expect(html).toContain('word!')
    expect(html).toMatch(/C<br>D/)
    expect(html).not.toContain('&amp;amp;')
    expect(html).toContain('A &amp; B')
    expect(html).not.toContain('ql-softbreak')
  })

  it('keeps an empty anchor and leaves a lone empty-line break as Quill\'s break', () => {
    const quill = mountQuill('<p><span id="day-2"></span>Second</p><p><br></p>')
    quill.insertText(1, '!', 'user')
    expect(quill.root.innerHTML).toContain('id="day-2"')
    expect(quill.root.innerHTML).toContain('Second')
    const empty = quill.root.querySelectorAll('p')[1]
    expect(empty?.innerHTML ?? '').not.toContain('ql-softbreak')
    expect(restoreInlineBreaks(quill.root.innerHTML)).toContain('id="day-2"')
  })

  it.each([
    ['<h2>Head</h2><br><p>text</p>', '<h2>Head</h2><p><br></p><p>text!</p>'],
    ['<p>a</p>\n<br><br>\n<p>b</p>', '<p>a</p><p><br></p><p><br></p><p>b!</p>'],
    ['<p>a<br><br>b</p>', '<p>a<br><br>b!</p>'],
    ['<p>a <strong>b</strong><br>c</p>', '<p>a <strong>b</strong><br>c!</p>'],
    ['<p>a</p>text<br><p>b</p>', '<p>a</p><p>text</p><p>b!</p>'],
  ])('keeps soft and structural breaks apart: %s', (html, saved) => {
    const quill = mountQuill(html)
    quill.insertText(quill.getLength() - 1, '!', 'user')
    expect(restoreInlineBreaks(quill.root.innerHTML)).toBe(saved)
  })

  it('keeps a nested list out of the item above it', () => {
    expect(mountQuill('<ul><li>q<br><ul><li>w</li></ul></li></ul>').getText()).toBe('q\nw\n')
  })

  it('keeps code lines apart', () => {
    const quill = mountQuill('<pre>l1<br>l2</pre>')
    expect(quill.getText()).toBe('l1\nl2\n')
  })
})
