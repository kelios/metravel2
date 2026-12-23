import { buildArticleEditorNativeHtml } from '@/components/article/articleEditorNativeHtml'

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
