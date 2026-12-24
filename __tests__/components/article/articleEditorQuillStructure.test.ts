import { runInContext, createContext } from 'node:vm'
import { QUILL_JS } from '@/utils/quillInlineAsset'
import { ensureArticleQuillFormats, preserveArticleStructure, restoreInlineBreaks } from '@/components/article/articleEditorQuillStructure'
import { ensureQuillContent, serializeQuillContent } from '@/components/article/articleEditorQuillHelpers'
import { ARTICLE_EDITOR_QUILL_WEB_CSS } from '@/components/article/QuillEditor.web'
import { sanitizeArticleEditorHtml } from '@/utils/articleEditorSanitize'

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

  const save = (html: string) => sanitizeArticleEditorHtml(serializeQuillContent(mountQuill(html).root))

  it.each([
    ['<p>a</p><br><p>b</p>', '<p>a</p><p><br /></p><p>b</p>'],
    ['<p>a</p><br><h2>b</h2>', '<p>a</p><p><br /></p><h2>b</h2>'],
    ['<ul><li>a</li></ul>\n<br>\n<p>b</p>', '<ul><li>a</li></ul><p><br /></p><p>b</p>'],
    ['a<br>b', '<p>a<br />b</p>'],
    ['<p>a<br><br>b</p>', '<p>a<br /><br />b</p>'],
  ])('keeps a break between blocks as an empty line: %s', (source, saved) => {
    expect(save(source)).toBe(saved)
  })

  // The embed is an empty span: without the rule «C<br>D» reads as «CD» in the editor.
  it('shows the saved line break on screen', () => {
    expect(ARTICLE_EDITOR_QUILL_WEB_CSS).toMatch(
      /\.ql-editor \.ql-softbreak::after \{\s*content: "\\A";\s*white-space: pre;/,
    )
  })

  it('does not glue the lines of a code block', () => {
    const lines = mountQuill('<pre>l1<br>l2</pre>').root.querySelectorAll('.ql-code-block')
    expect(Array.from(lines as ArrayLike<Element>, (line) => line.textContent)).toEqual(['l1', 'l2'])
  })

  it.each([
    ['<h2><span id="day-1"><strong>Day 1</strong></span></h2>', '<h2><strong><span id="day-1">Day 1</span></strong></h2>'],
    ['<p><span id="d">One <strong>two</strong> three</span></p>', '<p><span id="d">One </span><strong>two</strong> three</p>'],
    ['<h2 id="part"><em>A</em> b</h2>', '<h2><em><span id="part">A</span></em> b</h2>'],
  ])('saves the anchor of formatted text once, on a span: %s', (source, saved) => {
    expect(save(source)).toBe(saved)
    expect(save(saved)).toBe(saved)
  })

  it('keeps breaks and anchors when an empty editor is refilled', () => {
    const quill = mountQuill('')
    ensureQuillContent({ editor: quill, html: '<p>C<br>D<span id="x"></span></p>', remountQuill: () => {} })
    expect(quill.root.querySelectorAll('p')).toHaveLength(1)
    expect(serializeQuillContent(quill.root)).toMatch(/^<p>C<br>D<span id="x">/)
  })
})
