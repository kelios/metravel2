/**
 * @jest-environment jsdom
 */

// #3262: когда штатная вставка HTML в Quill бросает исключение, редактор
// присваивает HTML статьи в DOM напрямую. Эта запасная ветка обязана пройти
// рубеж toInertHtml: враждебная разметка не даёт ни одного `on*`-атрибута.
// Подменён только Quill (вставка бросает), рубеж — реальный.
import type React from 'react'

const HOSTILE =
  '<p>Текст<img src="x" onerror="globalThis.__pwned=1"></p><svg onload="globalThis.__pwned=2"></svg>' +
  '<script>globalThis.__pwned=3</script><a href="javascript:globalThis.__pwned=4">ссылка</a>'

type EditorProps = { value?: string; onChange?: (...args: unknown[]) => void; ref?: React.Ref<{ getEditor: () => unknown; isUnavailable: () => boolean }> }

let createElement: typeof import('react').createElement
let act: typeof import('react').act
let createRoot: typeof import('react-dom/client').createRoot
let QuillEditorWeb: React.ComponentType<EditorProps>
let lastRoot: HTMLElement | null = null

class FakeAttributor {
  attrName: string
  constructor(name: string) { this.attrName = name }
}

class ThrowingQuill {
  static formats = new Map<string, unknown>()
  root: HTMLElement
  scroll = { query: (name: string) => ThrowingQuill.formats.get('formats/' + name) }
  clipboard = {
    dangerouslyPasteHTML: () => {
      throw new Error('paste failed')
    },
    convert: () => {
      throw new Error('convert failed')
    },
    addMatcher: jest.fn(),
    onPaste: jest.fn(),
  }

  constructor(container: HTMLElement) {
    this.root = document.createElement('div')
    container.appendChild(this.root)
    lastRoot = this.root
  }

  // Без Parchment редактор не создаётся вовсе (#4835: иначе он молча терял бы якоря).
  // Имитируем действующий реестр, чтобы проверить именно ошибку вставки (#3262).
  static import(name: string) {
    if (name === 'parchment') return { Attributor: FakeAttributor, EmbedBlot: class {}, Scope: { INLINE_ATTRIBUTE: 5 } }
    if (name === 'delta') return class {}
    if (name === 'blots/block/embed') return class {}
    return this.formats.get(name)
  }

  static register(format: { attrName?: string; blotName?: string }) {
    this.formats.set('formats/' + (format.attrName || format.blotName), format)
  }

  getModule(name: string) {
    return name === 'clipboard' ? this.clipboard : null
  }

  enable() {}
  disable() {}

  getSelection() {
    return null
  }

  setContents() {
    throw new Error('setContents failed')
  }

  on() {}

  off() {}
}

const executableTraces = (root: HTMLElement): string[] =>
  Array.from(root.querySelectorAll('*')).flatMap((el) => [
    ...Array.from(el.attributes)
      .filter((attr) => attr.name.toLowerCase().startsWith('on') || /^\s*javascript:/i.test(attr.value))
      .map((attr) => `${el.tagName.toLowerCase()}[${attr.name}]`),
    ...(['script', 'svg'].includes(el.tagName.toLowerCase()) ? [el.tagName.toLowerCase()] : []),
  ])

describe('QuillEditor.web — запасная ветка вставки HTML (#3262)', () => {
  beforeAll(() => {
    jest.resetModules()
    jest.doMock('react-native', () => jest.requireActual('react-native-web'))
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    ;({ createElement, act } = require('react'))
    ;({ createRoot } = require('react-dom/client'))
    QuillEditorWeb = require('@/components/article/QuillEditor.web').default
  })

  beforeEach(() => {
    ;(window as unknown as { Quill?: unknown }).Quill = ThrowingQuill
    lastRoot = null
  })

  afterEach(() => {
    delete (window as unknown as { Quill?: unknown }).Quill
    document.body.innerHTML = ''
  })

  const mount = async (value: string) => {
    const host = document.createElement('div')
    document.body.appendChild(host)
    const root = createRoot(host)
    await act(async () => {
      root.render(createElement(QuillEditorWeb, { value }))
    })
    return root
  }

  it('начальное значение: при сбое вставки в DOM нет исполняемого', async () => {
    const root = await mount(HOSTILE)
    expect(lastRoot).not.toBeNull()
    const editorRoot = lastRoot as unknown as HTMLElement
    expect(editorRoot.textContent).toContain('Текст')
    expect(executableTraces(editorRoot)).toEqual([])
    act(() => root.unmount())
  })

  it.each(['missing parchment', 'partially registered formats', 'missing runtime format'] as const)(
    'fails closed for %s before an otherwise successful lossy import can become editable',
    async (failure) => {
      const imports = new Map<string, unknown>()
      const lossyPaste = jest.fn()
      const observedChange = jest.fn()
      const editorRef = { current: null as { getEditor: () => unknown; isUnavailable: () => boolean } | null }
      const incompatible = jest.fn((container: HTMLElement) => {
        const node = document.createElement('div')
        node.className = 'ql-editor'
        node.contentEditable = 'true'
        container.appendChild(node)
        return {
          root: node,
          scroll: { query: (name: string) => name === 'softbreak' ? undefined : imports.get('formats/' + name) },
          clipboard: { dangerouslyPasteHTML: lossyPaste },
          getModule: jest.fn(),
          enable: jest.fn(), disable: jest.fn(), on: jest.fn(), off: jest.fn(),
        }
      })
      Object.assign(incompatible, {
        import: (name: string) => name === 'parchment'
          ? failure === 'missing parchment' ? {} : { Attributor: FakeAttributor, EmbedBlot: class {}, Scope: { INLINE_ATTRIBUTE: 1 } }
          : imports.get(name),
        register: (format: { attrName?: string; blotName?: string }) => {
          if (failure === 'partially registered formats' && format.blotName === 'softbreak') return
          imports.set('formats/' + (format.attrName || format.blotName), format)
        },
      })
      ;(window as unknown as { Quill?: unknown }).Quill = incompatible
      const host = document.createElement('div')
      document.body.appendChild(host)
      const root = createRoot(host)
      const render = (text: string) => root.render(createElement(QuillEditorWeb, {
        value: '<p><span id="day-2"></span>A &amp; B<br>' + text + '</p>' + HOSTILE,
        ref: editorRef, onChange: observedChange,
      }))
      try {
        await act(async () => render('C'))
        const preview = host.querySelector<HTMLElement>('[data-editor-unavailable="true"]')
        expect(preview).not.toBeNull()
        expect(preview?.getAttribute('contenteditable')).toBe('false')
        expect(preview?.querySelector('#day-2')).not.toBeNull()
        expect(preview?.querySelector('br')).not.toBeNull()
        expect(preview?.textContent).toContain('A & B')
        expect(executableTraces(preview!)).toEqual([])
        expect(host.querySelector('.ql-editor')).toBeNull()
        expect(editorRef.current?.getEditor()).toBeNull()
        expect(editorRef.current?.isUnavailable()).toBe(true)
        if (failure !== 'missing runtime format') expect(incompatible).not.toHaveBeenCalled()
        expect(lossyPaste).not.toHaveBeenCalled()
        preview?.dispatchEvent(new window.Event('input', { bubbles: true }))
        await act(async () => render('Replacement'))
        expect(host.querySelector('[data-editor-unavailable="true"]')?.textContent).toContain('Replacement')
        expect(host.querySelector('#day-2')).not.toBeNull()
        expect(host.querySelector('br')).not.toBeNull()
        expect(observedChange).not.toHaveBeenCalled()
        expect(editorRef.current?.getEditor()).toBeNull()
        expect(lossyPaste).not.toHaveBeenCalled()
      } finally { await act(async () => root.unmount()) }
    },
  )

  it('внешняя синхронизация значения: при сбое setContents в DOM нет исполняемого', async () => {
    const host = document.createElement('div')
    document.body.appendChild(host)
    const root = createRoot(host)
    await act(async () => {
      root.render(createElement(QuillEditorWeb, { value: '<p>старт</p>' }))
    })
    await act(async () => {
      root.render(createElement(QuillEditorWeb, { value: HOSTILE }))
    })
    const editorRoot = lastRoot as unknown as HTMLElement
    expect(editorRoot.textContent).toContain('Текст')
    expect(executableTraces(editorRoot)).toEqual([])
    expect((globalThis as { __pwned?: unknown }).__pwned).toBeUndefined()
    act(() => root.unmount())
  })
})
