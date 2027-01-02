import { buildArticleEditorNativeHtml, stripQuillCursor } from '@/components/article/articleEditorNativeHtml'

// #1041 — native rich-text редактор (Quill в WebView). Билдер чистый, поэтому
// контракт «работает офлайн» и «команды из RN доходят на Android» проверяем без
// рендера WebView.
const build = (variant: 'default' | 'compact' = 'default') =>
  buildArticleEditorNativeHtml({
    borderColor: '#e0e0e0',
    codeBackgroundColor: '#f5f4f2',
    linkColor: '#547769',
    placeholder: JSON.stringify('Напишите текст'),
    initialContent: JSON.stringify('<p>hello</p>'),
    surfaceColor: '#ffffff',
    surfaceElevatedColor: '#fafafa',
    textColor: '#111111',
    textSecondaryColor: '#777777',
    variant, sourceActivation: 'native-html-fixture',
  })

describe('stripQuillCursor', () => {
  it('removes the service caret and keeps the surrounding text', () => {
    expect(stripQuillCursor('<p>Day<span class="ql-cursor">\uFEFF</span> one</p>')).toBe('<p>Day one</p>');
    expect(stripQuillCursor('<p><span id="day-1">&#8203;</span></p>')).toContain('id="day-1"');
  });
});

describe('buildArticleEditorNativeHtml', () => {
  // Регрессия: движок тянулся с cdn.jsdelivr.net — без сети редактор
  // открывался пустым и без сообщения об ошибке.
  it('inlines the Quill engine instead of loading it from a CDN', () => {
    const html = build()

    expect(html).not.toContain('cdn.jsdelivr.net')
    expect(html).not.toContain('<link href="https://')
    expect(html).not.toContain('<script src="https://')
    // Инлайн-движок и его тема реально попали в документ.
    expect(html).toContain('.ql-editor')
    expect(html).toContain('Quill')
    expect(html).toContain("querySelectorAll('.ql-cursor')")
  })

  it('replaces native editor content before applying an external HTML sync', () => {
    const html = build('compact')

    const clearIndex = html.indexOf("quill.setText('', 'silent');")
    const pasteIndex = html.indexOf("replaceDocument(data.html, 'api');")

    expect(clearIndex).toBeGreaterThan(-1)
    expect(pasteIndex).toBeGreaterThan(clearIndex)
  })

  // Регрессия: RN доставляет postMessage на Android в document, а слушатель
  // висел только на window — ни одна команда из RN не доходила.
  it('listens for host messages on both document and window', () => {
    const html = build()

    expect(html).toContain("document.addEventListener('message', handleHostMessage)")
    expect(html).toContain("window.addEventListener('message', handleHostMessage)")
  })

  it('handles every RN → WebView command', () => {
    const html = build()

    expect(html).toContain("data.type === 'set-content'")
    expect(html).toContain("data.type === 'insert-image'")
    expect(html).toContain("data.type === 'undo'")
    expect(html).toContain("data.type === 'redo'")
    expect(html).toContain("data.type === 'insert-anchor'")
  })

  it('reports readiness and content changes back to RN', () => {
    const html = build()

    expect(html).toContain("type: 'ready'")
    expect(html).toContain("type: 'content-change'")
    expect(html).toContain("type: 'request-image-upload'")
  })

  it('embeds the provided initial content and placeholder', () => {
    const html = build()

    expect(html).toContain('<p>hello</p>')
    expect(html).toContain('Напишите текст')
  })

  it('applies compact toolbar sizing only for the compact variant', () => {
    expect(build('compact')).toContain('.ql-toolbar button { width: 32px; height: 32px; }')
    expect(build('default')).not.toContain('.ql-toolbar button { width: 32px; height: 32px; }')
  })

  // Регрессия: панель форматирования стояла НАД текстом, а системное меню
  // выделения ("Вырезать / Копировать / …") рисуется поверх выделения — кнопки
  // ссылки и картинки оказывались под ним и вставить их было нечем.
  it('docks the format toolbar below the editor so the selection menu cannot cover it', () => {
    const html = build('compact')

    const editorIndex = html.indexOf('<div id="editor"></div>')
    const toolbarIndex = html.indexOf('<div id="toolbar">')

    expect(editorIndex).toBeGreaterThan(-1)
    expect(toolbarIndex).toBeGreaterThan(editorIndex)
    expect(html).toContain('border-top: 1px solid var(--editor-borderColor)')
    expect(html).not.toContain('border-bottom: 1px solid var(--editor-borderColor)')
    // Нижний запас редактора: последняя строка не прилипает к панели.
    expect(html).toContain('padding: 16px 16px 72px')
  })

  // Регрессия: инлайненная тема quill.snow нарисована под светлый фон — иконки
  // панели #444, ссылки #06c, рамки #ccc/#000, подложка кода #f0f0f0 и белый
  // тултип. На тёмной теме панель пропадала (#444 на тёмной подложке ≈ 1.4:1).
  it('repaints the vendor quill palette with theme tokens', () => {
    const html = build()

    expect(html).toContain('--editor-textSecondaryColor: #777777;')
    expect(html).toContain('--editor-linkColor: #547769;')
    expect(html).toContain('--editor-codeBackgroundColor: #f5f4f2;')
    expect(html).toContain('--editor-surfaceElevatedColor: #fafafa;')
    expect(html).toContain('stroke: var(--editor-textSecondaryColor);')
    expect(html).toContain('fill: var(--editor-textSecondaryColor);')
    expect(html).toContain('.ql-editor a {\n      color: var(--editor-linkColor);')
    expect(html).toContain('.ql-snow .ql-editor code {\n      background-color: var(--editor-codeBackgroundColor);')
    expect(html).toContain('.ql-editor td {\n      border-color: var(--editor-textSecondaryColor);')
    expect(html).toContain('.ql-snow .ql-tooltip {\n      background-color: var(--editor-surfaceElevatedColor);')
  })

  // Вендорные правила `.ql-snow .ql-editor <тег>` весомее голого `.ql-editor <тег>`,
  // поэтому переопределения обязаны нести в селекторе ещё и `.ql-snow`.
  it('outweighs the vendor rules that already carry .ql-snow', () => {
    const html = build()

    for (const selector of ['blockquote', 'code', 'li > .ql-ui']) {
      expect(html).toContain(`.ql-snow .ql-editor ${selector} {`)
    }
  })
})

describe('native delayed photo bridge', () => {
  it.each(['document', 'window'])('uses the live caret and keeps text on %s host delivery', (target) => {
    // Execute the generated application script, isolating Quill and the host.
    // No device, media library, or backend is involved.
    const { runInNewContext } = require('node:vm')
    const html = build()
    const script = html.slice(html.lastIndexOf('<script>') + '<script>'.length, html.lastIndexOf('</script>'))
    let text = 'ABCDE'
    let selection = { index: 1, length: 2 }
    let requestImage!: () => void
    const postMessage = jest.fn()
    const listeners: Record<string, (event: { data: string }) => void> = {}
    const context = {
      Quill: function () {
        return {
          root: { addEventListener: jest.fn(), get innerHTML() { return text } },
          clipboard: { dangerouslyPasteHTML: jest.fn() },
          on: jest.fn(),
          getModule: () => ({
            addHandler: (_name: string, handler: () => void) => { requestImage = handler },
          }),
          getSelection: () => selection,
          getLength: () => text.length + 1,
          insertEmbed: (index: number) => {
            text = text.slice(0, index) + '[IMG]' + text.slice(index)
          },
          setSelection: (index: number, length: number) => { selection = { index, length } },
        }
      },
      document: { querySelector: () => null, addEventListener: (_event: string, fn: typeof listeners[string]) => { listeners.document = fn } },
      window: {
        addEventListener: (_event: string, fn: typeof listeners[string]) => { listeners.window = fn },
        ReactNativeWebView: { postMessage },
      },
    }
    runInNewContext(script, context)
    requestImage()
    const ready = JSON.parse(postMessage.mock.calls[0][0])
    expect(JSON.parse(postMessage.mock.calls.at(-1)![0])).toEqual({ type: 'request-image-upload', sourceActivation: ready.sourceActivation, documentActivation: ready.documentActivation })
    // Typing while host upload is pending changes the selection inside WebView.
    text = 'xyz' + text
    selection = { index: 3, length: 0 }
    listeners[target]({ data: JSON.stringify({ type: 'insert-image', url: 'https://example.com/image.jpg', sourceActivation: ready.sourceActivation, documentActivation: ready.documentActivation }) })
    expect(text).toBe('xyz[IMG]ABCDE')
    expect(selection).toEqual({ index: 4, length: 0 })
  })
})

describe('native last input bridge', () => {
  it('posts the final user content synchronously before immediate host navigation', () => {
    const { runInNewContext } = require('node:vm')
    const html = build()
    const script = html.slice(html.lastIndexOf('<script>') + '<script>'.length, html.lastIndexOf('</script>'))
    let content = '<p>ABC</p>'
    let textChange!: (delta: unknown, oldDelta: unknown, source: string) => void
    const postMessage = jest.fn()
    const timers = new Map<number, () => void>()
    let nextTimer = 1
    runInNewContext(script, {
      Quill: function () {
        return {
          root: { addEventListener: jest.fn(), get innerHTML() { return content } },
          clipboard: { dangerouslyPasteHTML: jest.fn() },
          on: (_event: string, handler: typeof textChange) => { textChange = handler },
          getModule: () => null,
        }
      },
      document: { querySelector: () => null, addEventListener: jest.fn() },
      window: { addEventListener: jest.fn(), ReactNativeWebView: { postMessage } },
      setTimeout: (callback: () => void) => { const id = nextTimer++; timers.set(id, callback); return id },
      clearTimeout: (id: number) => timers.delete(id),
    })
    content = '<p>ABCD</p>'
    textChange({}, {}, 'user')
    content = '<p>ABCDE</p>'
    textChange({}, {}, 'user')
    // Native screen closes immediately; pending JS timers don't get to run.
    const ready = JSON.parse(postMessage.mock.calls[0][0])
    expect(JSON.parse(postMessage.mock.calls.at(-1)![0])).toEqual({
      type: 'content-change', html: '<p>ABCDE</p>', source: 'user', sourceActivation: ready.sourceActivation, documentActivation: ready.documentActivation,
    })
    expect(timers.size).toBe(0)
    postMessage.mockClear()
    textChange({}, {}, 'api')
    expect(postMessage).not.toHaveBeenCalled()
  })
})

it('bounds the expanded heading menu against the current visual viewport without moving the bottom toolbar (#4834)',()=>{
  const html=build('compact');
  expect(html).toContain('#toolbar .ql-picker.ql-header .ql-picker-options');
  expect(html).toContain('bottom: 100%;');
  expect(html).toContain('window.visualViewport');
  expect(html).toContain("headerOptions.style.position = 'fixed'");
  expect(html).toContain('Math.min(naturalHeight, available)');
  expect(html).toContain('overflow-y: auto;');
});
