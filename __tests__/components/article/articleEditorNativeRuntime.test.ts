import {normalizeAnchorId,isCanonicalAnchorId} from '@/utils/htmlUtils'
import { buildArticleEditorNativeHtml } from '@/components/article/articleEditorNativeHtml'
import { preserveArticleStructure } from '@/components/article/articleEditorQuillStructure'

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
    textSecondaryColor: '#888', variant, locale,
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
  const send = (target: 'document' | 'window', data: Record<string, unknown>) => {
    (target === 'document' ? window.document : window).dispatchEvent(new window.MessageEvent('message', { data: JSON.stringify(data) }))
  }
  return { dom, root, messages, send }
}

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

// #4835: одна правка на телефоне не меняет строки, абзацы и якоря статьи. Обе
// загрузки страницы (первая и `set-content`) и web-редактор дают одно и то же.
describe('native article structure', () => {
  it.each([
    ['<p>A &amp; B</p><p>C<br>D</p>', '<p>A &amp; B</p><p>C<br>D!</p>'],
    ['<p>a<br><br>b</p>', '<p>a<br><br>b!</p>'],
    ['<p>a</p><br><h2>b</h2><p>x</p>', '<p>a</p><p><br></p><h2>b</h2><p>x!</p>'],
    ['<h2><span id="day-1"><strong>Day 1</strong></span></h2><p>x</p>', '<h2><strong><span id="day-1">Day 1</span></strong></h2><p>x!</p>'],
    ['<p><span id="d">One <strong>two</strong></span></p><p>x</p>', '<p><span id="d">One </span><strong>two</strong></p><p>x!</p>'],
  ])('keeps lines and anchors after one edit: %s', async (html, saved) => {
    const { dom, messages, send } = fixture('default', undefined, html)
    const edited = () => {
      dom.window.quill.insertText(dom.window.quill.getLength() - 1, '!', 'user')
      return messages.filter((message: { type?: string }) => message.type === 'content-change').at(-1).html
    }
    try {
      expect(edited()).toBe(saved)
      send('document', { type: 'set-content', html })
      expect(edited()).toBe(saved)
      expect(dom.window.preserveArticleStructure(html)).toBe(preserveArticleStructure(html))
    } finally { await Promise.resolve(); dom.window.close() }
  })

  it('shows the saved line break on screen and keeps code lines apart', async () => {
    const { dom, root } = fixture('default', undefined, '<pre>l1<br>l2</pre>')
    try {
      expect(root.querySelectorAll('.ql-code-block')).toHaveLength(2)
      expect(dom.window.document.documentElement.innerHTML).toContain('.ql-softbreak::after { content: "\\A"; white-space: pre; }')
    } finally { await Promise.resolve(); dom.window.close() }
  })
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
