import { appendPlainTextToHtml, normalizeAnchorId, isCanonicalAnchorId } from '@/utils/htmlUtils'
import { buildArticleEditorNativeHtml } from '@/components/article/articleEditorNativeHtml'
import { isStructuralBreak } from '@/components/article/articleEditorQuillStructure'

const { JSDOM } = require('jsdom')

function fixture(
  variant: 'default' | 'compact' = 'default',
  locale?: 'ru' | 'be' | 'uk' | 'pl' | 'en',
  initialContent = '<p>text <span id="existing">target</span></p>',
) {
  const messages: any[] = []
  const dom = new JSDOM(buildArticleEditorNativeHtml({
    borderColor: '#ddd', codeBackgroundColor: '#eee', linkColor: '#123',
    placeholder: JSON.stringify('Text'),
    initialContent: JSON.stringify(initialContent),
    surfaceColor: '#fff', surfaceElevatedColor: '#eee', textColor: '#000',
    textSecondaryColor: '#888', variant, locale, sourceActivation: 'fixture-source',
  }), {
    runScripts: 'dangerously', pretendToBeVisual: true,
    beforeParse(window: any) {
      window.ReactNativeWebView = { postMessage: (value: string) => messages.push(JSON.parse(value)) }
      window.Range.prototype.getBoundingClientRect = () => ({ top: 0, bottom: 0, left: 0, right: 0, width: 0, height: 0 })
      window.Range.prototype.getClientRects = () => []
    },
  })
  const { window } = dom
  const root = window.document.querySelector('.ql-editor')
  const ready = messages.find(message => message.type === 'ready')
  const sendRaw = (target: 'document' | 'window', data: Record<string, unknown>) => {
    (target === 'document' ? window.document : window).dispatchEvent(new window.MessageEvent('message', { data: JSON.stringify(data) }))
  }
  const send = (target: 'document' | 'window', data: Record<string, unknown>) => sendRaw(target, { ...data, sourceActivation: ready.sourceActivation, documentActivation: ready.documentActivation })
  return { dom, root, messages, send, sendRaw }
}

describe('native Quill message origin', () => {
  it.each(['document', 'window'] as const)('rejects queued host commands crossing actual Quill runtime reload over %s', target => {
    const old = fixture();
    const fresh = fixture('default', undefined, '<p>New authoritative draft</p>');
    try {
      const previous = old.messages.find(message => message.type === 'ready');
      const before = fresh.root.innerHTML;
      expect(fresh.messages.find(message => message.type === 'ready').documentActivation).not.toBe(previous.documentActivation);
      fresh.sendRaw(target, { type: 'insert-image', url: 'https://example.com/retired.jpg', sourceActivation: previous.sourceActivation, documentActivation: previous.documentActivation });
      fresh.sendRaw(target, { type: 'set-content', html: '<p>RETIRED</p>', sourceActivation: previous.sourceActivation, documentActivation: previous.documentActivation });
      fresh.sendRaw(target, { type: 'set-content', html: '<p>UNTAGGED</p>' });
      expect(fresh.root.innerHTML).toBe(before);
      fresh.send(target, { type: 'insert-image', url: 'https://example.com/current.jpg' });
      expect(fresh.root.querySelector('img')?.getAttribute('src')).toBe('https://example.com/current.jpg');
      fresh.send(target, { type: 'set-content', html: '<p>Current authoritative</p>' });
      expect(fresh.root.textContent).toContain('Current authoritative');
    } finally { old.dom.window.close(); fresh.dom.window.close(); }
  });
  it.each(['document', 'window'] as const)('proves itself only when asked by its own name, over %s', target => {
    const { dom, root, messages, send, sendRaw } = fixture();
    try {
      const { sourceActivation, documentActivation } = messages.find(message => message.type === 'ready');
      const before = root.innerHTML;
      sendRaw(target, { type: 'prove-document', nonce: 'n1', sourceActivation, documentActivation: 'replaced' });
      expect(messages.filter(message => message.type === 'document-proof')).toEqual([]);
      send(target, { type: 'prove-document', nonce: 'n2' });
      expect(messages.filter(message => message.type === 'document-proof'))
        .toEqual([{ type: 'document-proof', nonce: 'n2', sourceActivation, documentActivation }]);
      expect(root.innerHTML).toBe(before);
    } finally { dom.window.close(); }
  });
  it('binds ready, actual toolbar image and user edits to one runtime/source activation', () => {
    const { dom, messages } = fixture();
    try {
      const ready = messages.find(message => message.type === 'ready');
      expect(ready).toMatchObject({ sourceActivation: 'fixture-source', documentActivation: expect.any(String) });
      dom.window.quill.getModule('toolbar').handlers.image();
      dom.window.quill.insertText(0, 'test ', 'user');
      const outgoing = messages.filter(message => ['request-image-upload', 'content-change'].includes(message.type));
      expect(outgoing.map(message => message.type)).toEqual(expect.arrayContaining(['request-image-upload', 'content-change']));
      for (const message of outgoing) expect(message).toMatchObject({ sourceActivation: ready.sourceActivation, documentActivation: ready.documentActivation });
    } finally { dom.window.close(); }
  });
});

describe('bundled native Quill anchor bridge', () => {
  it.each(['document', 'window'] as const)('inserts a real unique anchor over %s and preserves history/sync', target => {
    const { dom, root, messages, send } = fixture()
    try {
      expect(messages.some(message => message.type === 'ready')).toBe(true)
      send(target, { type: 'insert-anchor', id: 'day-1' })
      expect(root.querySelectorAll('#day-1')).toHaveLength(1)
      expect(root.querySelectorAll('#existing')).toHaveLength(1)
      expect(messages.some(message => message.type === 'content-change' && message.html.includes('id="day-1"') && !message.html.includes('ql-cursor'))).toBe(true)
      const html = root.innerHTML
      send(target, { type: 'insert-anchor', id: 'day-1' })
      expect(root.querySelectorAll('#day-1')).toHaveLength(1)
      expect(root.innerHTML).toBe(html)
      expect(messages.some(message => message.type === 'anchor-insert-error')).toBe(true)
      send(target, { type: 'undo' })
      expect(root.querySelectorAll('#day-1')).toHaveLength(0)
      send(target, { type: 'redo' })
      expect(root.querySelectorAll('#day-1')).toHaveLength(1)
      send(target, { type: 'set-content', html })
      expect(root.querySelectorAll('#day-1')).toHaveLength(1)
      expect(root.querySelectorAll('#existing')).toHaveLength(1)
      send(target, { type: 'insert-anchor', id: 'dzień-2' })
      expect(root.querySelectorAll('#dzień-2')).toHaveLength(1)
    } finally { dom.window.close() }
  })
})

describe('native editor in-place theme changes', () => {
  it.each(['document', 'window'] as const)('keeps unsaved text, selection and undo/redo history over %s', target => {
    const { dom, root, messages, send } = fixture()
    try {
      const quill = dom.window.quill
      quill.history.clear()
      quill.insertText(0, 'Draft ', 'user')
      quill.history.cutoff()
      quill.setSelection(2, 3, 'silent')
      const before = root.innerHTML
      const messageCount = messages.length
      send(target, { type: 'set-theme', theme: { surfaceColor: '#222', textColor: '#eee' } })
      expect(dom.window.quill).toBe(quill)
      expect(root.innerHTML).toBe(before)
      expect(quill.getSelection()).toEqual(expect.objectContaining({ index: 2, length: 3 }))
      expect(messages).toHaveLength(messageCount)
      const style = dom.window.document.documentElement.style
      expect(style.getPropertyValue('--editor-surfaceColor')).toBe('#222')
      expect(style.getPropertyValue('--editor-textColor')).toBe('#eee')
      send(target, { type: 'undo' })
      expect(root.textContent).not.toContain('Draft ')
      send(target, { type: 'redo' })
      expect(root.textContent).toContain('Draft ')
    } finally { dom.window.close() }
  })
})

describe('empty native anchors', () => {
  it('keeps an empty anchor id through load, a text edit, and host sync', () => {
    const html = '<p><span id="day-2"></span>Second day text</p>'
    const { dom, root, messages, send } = fixture('default', undefined, html)
    try {
      expect(root.querySelectorAll('#day-2')).toHaveLength(1)
      dom.window.quill.insertText(dom.window.quill.getLength() - 1, '!', 'user')
      expect(root.querySelectorAll('#day-2')).toHaveLength(1)
      const posted = messages.filter((message: { type?: string }) => message.type === 'content-change').at(-1)
      expect(posted.html).toContain('id="day-2"')
      expect(posted.html).not.toContain('ql-cursor')
      send('window', { type: 'set-content', html })
      expect(root.querySelectorAll('#day-2')).toHaveLength(1)
      expect(root.textContent).toContain('Second day text')
    } finally { dom.window.close() }
  })
})

describe('persisted empty native anchors (#4836)', () => {
  it.each(['document', 'window'] as const)('preserves empty anchors in initial content and %s host sync', target => {
    const html = '<p><span id="day-1"></span>First <span id="Legacy_ID">target</span></p>'
    const { dom, root, messages, send } = fixture('default', 'ru', html)
    try {
      const quill = dom.window.quill
      expect(root.querySelectorAll('#day-1')).toHaveLength(1)
      expect(root.querySelector('#Legacy_ID')?.textContent).toBe('target')
      quill.insertText(2, '!', {}, 'user')
      expect(messages.some(message => message.type === 'content-change' && message.html.includes('id="day-1"'))).toBe(true)
      quill.history.undo()
      expect(root.querySelectorAll('#day-1')).toHaveLength(1)
      quill.history.redo()
      expect(root.querySelectorAll('#day-1')).toHaveLength(1)
      send(target, { type: 'set-content', html: '<p><span id="day-2"></span>Second</p>' })
      expect(root.querySelectorAll('#day-2')).toHaveLength(1)
      expect(root.querySelectorAll('#day-1')).toHaveLength(0)
      send(target, { type: 'insert-anchor', id: 'day-2' })
      expect(root.querySelectorAll('#day-2')).toHaveLength(1)
      expect(messages.some(message => message.type === 'anchor-insert-error')).toBe(true)
    } finally { dom.window.close() }
  })
})

describe('formatted and duplicate native anchors (#4836)', () => {
  it('keeps one target for rich runs, including strong-only, and preserves existing target during paste', () => {
    const html = '<p><span id="legacy">A<strong>B</strong>C</span> <strong><span id="only-strong">D</span></strong></p><p><span id="legacy">Repeated</span></p>'
    const { dom, root, messages, send } = fixture('default', 'ru', html)
    try {
      const quill = dom.window.quill
      expect(root.querySelectorAll('#legacy')).toHaveLength(1)
      expect(root.querySelectorAll('#only-strong')).toHaveLength(1)
      expect(root.querySelector('#only-strong')?.tagName).toBe('SPAN')
      expect(root.textContent.replace(/\u200b/g, '')).toContain('ABC DRepeated')
      expect(Array.from(root.querySelectorAll('strong')).map((node: any) => node.textContent).join('')).toBe('BD')
      quill.clipboard.dangerouslyPasteHTML(0, '<span id="legacy">New</span> <span id="new">Unique</span>', 'user')
      expect(root.querySelectorAll('#legacy')).toHaveLength(1)
      expect(root.querySelectorAll('#new')).toHaveLength(1)
      expect(root.innerHTML.indexOf('New')).toBeLessThan(root.innerHTML.indexOf('id="legacy"'))
      expect(messages.some(message => message.type === 'content-change' && message.html.includes('id="only-strong"'))).toBe(true)
      const saved = root.innerHTML
      send('window', { type: 'set-content', html: saved })
      expect(root.querySelectorAll('#legacy')).toHaveLength(1)
      expect(root.querySelectorAll('#only-strong')).toHaveLength(1)
      expect(root.querySelectorAll('#new')).toHaveLength(1)
    } finally { dom.window.close() }
  })
})

it('exports a unique native target after partial formatting of a plain anchor', () => {
  const { dom, root, messages, send } = fixture('default', 'ru', '<p><span id="plain">ABC</span></p>')
  try {
    dom.window.quill.formatText(1, 1, 'bold', true, 'user')
    const saved = messages.filter(message => message.type === 'content-change').pop()?.html
    const parsed = new dom.window.DOMParser().parseFromString(saved, 'text/html')
    expect(parsed.querySelectorAll('#plain')).toHaveLength(1)
    expect(parsed.querySelector('#plain')?.tagName).toBe('SPAN')
    expect(parsed.querySelector('strong')?.textContent).toBe('B')
    expect(parsed.body.textContent.replace(/\u200b/g, '')).toBe('ABC')
    send('window', { type: 'set-content', html: saved })
    expect(root.querySelectorAll('#plain')).toHaveLength(1)
  } finally { dom.window.close() }
})

describe('bundled native toolbar accessibility', () => {
  it.each(['default', 'compact'] as const)('has unique names for every %s button and exposes pressed state', async variant => {
    const { dom } = fixture(variant, 'ru')
    try {
      const buttons = Array.from(dom.window.document.querySelectorAll('#toolbar button')) as HTMLElement[]
      const labels = buttons.map(button => button.getAttribute('aria-label'))
      expect(labels.every(label => Boolean(label))).toBe(true)
      expect(new Set(labels).size).toBe(buttons.length)
      expect(buttons.every(button => button.hasAttribute('aria-pressed'))).toBe(true)
      dom.window.quill.setSelection(0, 1, 'user')
      dom.window.quill.formatText(0, 1, 'bold', true, 'user')
      expect(dom.window.document.querySelector('#toolbar .ql-bold').getAttribute('aria-pressed')).toBe('true')
      dom.window.quill.formatText(0, 1, 'bold', false, 'user')
      expect(dom.window.document.querySelector('#toolbar .ql-bold').getAttribute('aria-pressed')).toBe('false')
      if (variant === 'default') {
        const heading = dom.window.document.querySelector('.ql-picker.ql-header')
        expect(heading.querySelector('.ql-picker-label').getAttribute('aria-label')).toBe('Уровень заголовка')
        const options = Array.from(heading.querySelectorAll('.ql-picker-item')) as HTMLElement[]
        expect(options.every(option => Boolean(option.getAttribute('aria-label')))).toBe(true)
        expect(options.filter(option => option.getAttribute('aria-pressed') === 'true')).toHaveLength(1)
        dom.window.quill.formatLine(0, 1, 'header', 2, 'user')
        expect(heading.querySelector('.ql-picker-item[data-value="2"]').getAttribute('aria-pressed')).toBe('true')
        expect(options.filter(option => option.getAttribute('aria-pressed') === 'true')).toHaveLength(1)
      }
    } finally { await Promise.resolve(); dom.window.close() }
  })

  it.each([
    ['be', 'Тлусты'], ['uk', 'Жирний'], ['pl', 'Pogrubienie'], ['en', 'Bold'],
  ] as const)('uses the %s locale in the actual native toolbar', (locale, bold) => {
    const { dom } = fixture('compact', locale)
    try { expect(dom.window.document.querySelector('#toolbar .ql-bold').getAttribute('aria-label')).toBe(bold) }
    finally { dom.window.close() }
  })
})

describe('Unicode anchor host/bridge contract (#5069)',()=>{
  it.each([
    ['  День  № 2 ','день-2'],
    [' Zażółć   GĘŚLĄ jaźń! ','zażółć-gęślą-jaźń'],
    [' Stop -- 3 _ East ','stop-3-_-east'],
    ['東京  123','東京-123'],
    ['...',''],
  ])('normalizes %s once in the host, inserts only a canonical unique anchor', (raw,expected)=>{
    expect(normalizeAnchorId(raw)).toBe(expected)
    const {dom,root,messages,send}=fixture()
    try{
      const normalized=normalizeAnchorId(raw)
      expect(isCanonicalAnchorId(normalized)).toBe(Boolean(expected))
      send('document',{type:'insert-anchor',id:normalized})
      if(expected){
        expect(Array.from(root.querySelectorAll('[id]')).some((node:any)=>node.id===expected)).toBe(true)
        send('window',{type:'insert-anchor',id:normalizeAnchorId(raw)})
        expect(Array.from(root.querySelectorAll('[id]')).filter((node:any)=>node.id===expected)).toHaveLength(1)
      }
      expect(messages.some(message=>message.type==='anchor-insert-error')).toBe(true)
      expect(root.querySelectorAll('#existing')).toHaveLength(1)
    }finally{dom.window.close()}
  })
  it('rejects malformed or noncanonical bridge values instead of injecting HTML, and leaves persisted anchors unchanged',()=>{
    const {dom,root,messages,send}=fixture()
    try{
      send('window',{type:'set-content',html:'<p>Text <span id="Legacy_ID">old</span></p>'})
      const before=root.innerHTML
      for(const id of [' A ','a--b','"><img src=x>',42,null])send('document',{type:'insert-anchor',id})
      expect(root.innerHTML).toBe(before)
      expect(root.querySelectorAll('#Legacy_ID')).toHaveLength(1)
      expect(messages.filter(message=>message.type==='anchor-insert-error')).toHaveLength(5)
    }finally{dom.window.close()}
  })
})

// #4835: one edit on a phone changes neither the lines nor the paragraphs of an article,
// whether it arrived as the initial document or through `set-content`.
describe('native line breaks', () => {
  it.each([
    ['<p>A &amp; B</p><p>C<br>D <span id="day-2">word</span></p>', '<p>A &amp; B</p><p>C<br>D <span id="day-2">word!</span></p>'],
    ['<h2>Head</h2><br><p>text</p>', '<h2>Head</h2><p><br></p><p>text!</p>'],
    ['<p>a<br><br>b</p>', '<p>a<br><br>b!</p>'],
    ['<p>a <strong>b</strong><br>c</p>', '<p>a <strong>b</strong><br>c!</p>'],
    ['<p>a</p>text<br><p>b</p>', '<p>a</p><p>text</p><p>b!</p>'],
  ])('survive an edit: %s', (html, saved) => {
    const { dom, messages, send } = fixture('default', undefined, html)
    const edited = () => {
      dom.window.quill.insertText(dom.window.quill.getLength() - 1, '!', 'user')
      return messages.filter((message: { type?: string }) => message.type === 'content-change').at(-1).html
    }
    try {
      expect(edited()).toBe(saved)
      send('document', { type: 'set-content', html })
      expect(edited()).toBe(saved)
    } finally { dom.window.close() }
  })

  it('keeps a nested list out of the item above it', () => {
    const { dom } = fixture('default', undefined, '<ul><li>q<br><ul><li>w</li></ul></li></ul>')
    try {
      expect(dom.window.quill.getText()).toMatch(/^q\nw\n/)
    } finally { dom.window.close() }
  })

  it('keeps code lines apart', () => {
    const { dom } = fixture('default', undefined, '<pre>l1<br>l2</pre>')
    try {
      expect(dom.window.quill.getText()).toMatch(/^l1\nl2\n/)
    } finally { dom.window.close() }
  })

  it('classifies every break as the web editor does', () => {
    const { dom } = fixture()
    const html = '<p>a<br>b</p><br><p><br></p><p>\uFEFF<br> </p><pre>x<br>y</pre><ul><li>q<br><ul><li>w</li></ul></li></ul><div>z</div>tail<br><blockquote><p>k</p><br></blockquote><br>end<br>'
    try {
      const breaks = Array.from(new DOMParser().parseFromString(html, 'text/html').querySelectorAll('br'))
      const native = breaks.map(node => dom.window.isStructuralBreak(node))
      expect(native).toEqual(breaks.map(isStructuralBreak))
      expect(native).toEqual([false, true, true, true, true, true, true, true, false, false])
    } finally { dom.window.close() }
  })
})

describe('the line Quill keeps after the last block', () => {
  const VIDEO = '<iframe class="ql-video" frameborder="0" allowfullscreen="true" src="https://www.youtube.com/embed/x"></iframe>'
  const endings = [
    ['paragraph', '<p>end</p>'], ['heading', '<h2>end</h2>'], ['list', '<ul><li>end</li></ul>'],
    ['quote', '<blockquote>end</blockquote>'], ['code', '<pre>end</pre>'], ['video', VIDEO],
    ['table', '<table><tbody><tr><td>end</td></tr></tbody></table>'], ["author's blank line", '<h2>end</h2><p><br></p>'],
  ]
  const cases = endings.flatMap(([name, ending]) => [false, true].map(replaced => [name, replaced ? 'set-content' : 'initial document', ending, replaced] as const))

  const open = (ending: string, replaced: boolean) => {
    const html = `<p>start</p>${ending}`
    const page = fixture('default', undefined, replaced ? '<h2>old</h2>' : html)
    if (replaced) page.send('document', { type: 'set-content', html })
    const saved = () => page.messages.filter(message => message.type === 'content-change').at(-1)?.html as string
    return { ...page, saved }
  }

  it.each(cases)('%s, %s: an edit elsewhere saves no extra paragraph', (_name, _way, ending, replaced) => {
    const { dom, saved } = open(ending, replaced)
    try {
      dom.window.quill.insertText(0, 'Z', 'user')
      const blocks = new JSDOM(saved()).window.document.body.children
      expect(blocks).toHaveLength(new JSDOM(`<p>start</p>${ending}`).window.document.body.children.length)
      expect(blocks[0].textContent).toBe('Zstart')
    } finally { dom.window.close() }
  })

  it.each([['paragraph', '<p>end</p>'], ['heading', '<h2>end</h2>']])('%s: clearing the whole article saves the same empty document', (_name, ending) => {
    const { dom, saved } = open(ending, false)
    try {
      dom.window.quill.deleteText(0, dom.window.quill.getLength() - 1, 'user')
      expect(saved()).toBe('<p><br></p>')
    } finally { dom.window.close() }
  })

  it.each(cases)('%s, %s: a photo and an anchor added before any tap follow the text', (name, _way, ending, replaced) => {
    for (const [selector, command] of [['img', { type: 'insert-image', url: 'https://example.com/a.jpg' }], ['#day-9', { type: 'insert-anchor', id: 'day-9' }]] as const) {
      const { dom, saved, send } = open(ending, replaced)
      try {
        send('document', command)
        const body = new JSDOM(saved()).window.document.body
        const last = body.lastElementChild!
        expect(last.nodeName).toBe('P')
        expect(last.querySelector(selector)).not.toBeNull()
        expect(body.querySelectorAll(selector)).toHaveLength(1)
        expect(body.children).toHaveLength(name === 'paragraph' || name === "author's blank line" ? new JSDOM(`<p>start</p>${ending}`).window.document.body.children.length : 3)
      } finally { dom.window.close() }
    }
  })
})

describe('native insertion point after a host replacement (#5518)', () => {
  const replace = async ({ send, dom }: ReturnType<typeof fixture>, text: string) => {
    send('window', { type: 'set-content', html: `<p>${text}</p>` })
    await new Promise(resolve => dom.window.setTimeout(resolve, 0))
  }

  it.each([
    ['image', { type: 'insert-image', url: 'https://example.com/photo.jpg' }, 'img'],
    ['anchor', { type: 'insert-anchor', id: 'day-7' }, '#day-7'],
  ] as const)('inserts the %s at the end until the author chooses a position', async (_name, command, selector) => {
    const page = fixture('default', 'ru', '<p>ABC</p>')
    const { dom, root, send } = page
    try {
      await replace(page, 'ABCDEF')
      send('document', command)
      expect(root.querySelector(selector)?.previousSibling?.textContent).toBe('ABCDEF')
    } finally { dom.window.close() }
  })

  it.each([
    ['image', ['insert-image']],
    ['anchor', ['insert-anchor']],
    ['undo', ['insert-image', 'undo']],
    ['redo', ['insert-image', 'undo', 'redo']],
  ] as const)('does not count the host %s command as a tap before appending text', async (_name, commands) => {
    const { dom, root, send, messages } = fixture('default', 'ru', '<p>ABC</p>')
    try {
      for (const type of commands) send('document', { type, url: 'https://example.com/first.jpg', id: 'day-7' })
      const edits = messages.filter(message => message.type === 'content-change')
      expect(edits).toHaveLength(commands.length)
      const saved = edits[edits.length - 1]
      const html = appendPlainTextToHtml(saved.html, 'DEFGHIJKL')
      send('window', { type: 'set-content', html })
      await new Promise(resolve => dom.window.setTimeout(resolve, 0))
      send('document', { type: 'insert-image', url: 'https://example.com/second.jpg' })
      expect(root.querySelector('img[src$="second.jpg"]')?.previousSibling?.textContent).toBe('DEFGHIJKL')
    } finally { dom.window.close() }
  })

  it('restores an explicit selection across successive replacements', async () => {
    const page = fixture('default', 'ru', '<p>ABC</p>')
    const { dom, root, send } = page
    try {
      dom.window.quill.setSelection(2, 0, 'user')
      await replace(page, 'ABCDEFGHI')
      await replace(page, 'ABCDEFGHIJKL')
      send('document', { type: 'insert-anchor', id: 'day-7' })
      expect(root.querySelector('#day-7')?.previousSibling?.textContent).toBe('AB')
    } finally { dom.window.close() }
  })
})

describe('caret reports for the host keyboard (#5517)', () => {
  const frame = (dom: any) => new Promise(resolve => dom.window.requestAnimationFrame(resolve))
  const reports = (messages: any[]) => messages.filter(message => /^editor-(caret|blur)$/.test(message.type))

  it('reports the edited line once per frame, then the blur', async () => {
    const { dom, messages } = fixture()
    try {
      const { quill } = dom.window
      let top = 40
      quill.getBounds = () => ({ top, height: 20 })
      quill.container.getBoundingClientRect = () => ({ top: 10 })
      await frame(dom)
      expect(reports(messages)).toEqual([])
      let range: { index: number; length: number } | null = { index: 2, length: 0 }
      quill.getSelection = () => range
      quill.insertText(2, 'a', 'user')
      quill.insertText(3, 'b', 'user')
      await frame(dom)
      await frame(dom)
      expect(reports(messages)).toEqual([expect.objectContaining({ type: 'editor-caret', top: 50, height: 20, sourceActivation: 'fixture-source' })])
      top = 64
      quill.insertText(4, 'c', 'user')
      await frame(dom)
      await frame(dom)
      expect(reports(messages).at(-1)).toMatchObject({ type: 'editor-caret', top: 74 })
      range = null
      quill.insertText(5, 'd', 'user')
      await frame(dom)
      await frame(dom)
      expect(reports(messages).map(message => message.type)).toEqual(['editor-caret', 'editor-caret', 'editor-blur'])
    } finally { dom.window.close() }
  })

  it.each(['', '<p>text</p>'])('reports a tap that leaves the caret of %j where it was', async (html) => {
    const { dom, root, messages } = fixture('default', undefined, html)
    try {
      dom.window.quill.getBounds = () => ({ top: 40, height: 20 })
      await frame(dom)
      for (let tap = 1; tap <= 2; tap += 1) {
        root.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }))
        await frame(dom)
        await frame(dom)
        expect(reports(messages)).toHaveLength(tap)
      }
    } finally { dom.window.close() }
  })
})
