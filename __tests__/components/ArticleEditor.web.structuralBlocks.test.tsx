/**
 * @jest-environment jsdom
 */

// Сводка-таблица и FAQ статьи 1010 испортились после правки соседнего абзаца в
// мастере: ячейки склеились в текст, а вопросов стало два. Quill и ArticleEditor
// здесь настоящие, подменены только порты окружения.
const SUMMARY =
  '<div class="travel-article-answer"><table><tbody>' +
  '<tr><th scope="row">Дорога</th><td>670 км</td></tr>' +
  '<tr><th scope="row">Озеро</th><td>3000 HUF. <a href="https://spaheviz.hu/en/">Цены</a>.</td></tr>' +
  '</tbody></table></div>'
const FAQ =
  '<section class="seo-faq" data-faq="metravel-seo"><h2>Частые вопросы</h2>' +
  '<details><summary><strong>Сколько дней?</strong></summary><div><div><p>Двух дней хватает.</p></div></div></details></section>'
const ARTICLE = `${SUMMARY}<p>Туман над водой.</p><h2>Озеро</h2><p>Вода тёплая.</p>${FAQ}<p>Конец.</p>`

let createElement: typeof import('react').createElement
let createRef: typeof import('react').createRef
let act: typeof import('react').act
let createRoot: typeof import('react-dom/client').createRoot
let ArticleEditorWeb: typeof import('@/components/article/ArticleEditor.web').default
let helpers: typeof import('@/components/article/articleEditorQuillHelpers')
let lifecycle: typeof import('@/components/article/articleEditorLifecycleHelpers')
let sanitize: typeof import('@/utils/articleEditorSanitize').sanitizeArticleEditorHtml

const serialize = (root: HTMLElement) => sanitize(helpers.serializeQuillContent(root))

const settle = async (ms = 0) => {
  for (let i = 0; i < 3; i += 1) await act(async () => { await new Promise((resolve) => setTimeout(resolve, ms)) })
}
const parse = (html: string) => new DOMParser().parseFromString(html, 'text/html')

describe('ArticleEditor.web — структурные блоки статьи', () => {
  let previousQuill: unknown

  beforeAll(() => {
    jest.resetModules()
    jest.doMock('react-native', () => jest.requireActual('react-native-web'))
    jest.doMock('@/context/AuthContext', () => ({ useAuth: () => ({ isAuthenticated: true }) }))
    jest.doMock('@/hooks/useTheme', () => {
      const colors = require('@/constants/designSystem').getThemedColors(false)
      return { useThemedColors: () => colors }
    })
    jest.doMock('@/hooks/useResponsive', () => ({
      useResponsive: () => ({ width: 1280, height: 800, isHydrated: true, isMobile: false }),
    }))
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    ;({ createElement, createRef, act } = require('react'))
    ;({ createRoot } = require('react-dom/client'))
    previousQuill = (window as { Quill?: unknown }).Quill
    ;(window as { Quill?: unknown }).Quill = require('quill/dist/quill.js')
    ArticleEditorWeb = require('@/components/article/ArticleEditor.web').default
    helpers = require('@/components/article/articleEditorQuillHelpers')
    lifecycle = require('@/components/article/articleEditorLifecycleHelpers')
    sanitize = require('@/utils/articleEditorSanitize').sanitizeArticleEditorHtml
  })

  afterAll(() => { (window as { Quill?: unknown }).Quill = previousQuill })

  const mount = async (content: string, expectEditor = true) => {
    const host = document.createElement('div')
    document.body.appendChild(host)
    const root = createRoot(host)
    const ref = createRef<{ getEditor: () => any }>()
    const onChange = jest.fn()
    const onManualSave = jest.fn()
    const rerender = (next: string) => act(async () =>
      root.render(createElement(ArticleEditorWeb, { content: next, onChange, onManualSave, ref } as any)))
    await rerender(content)
    const ready = () => expectEditor ? ref.current?.getEditor()?.root : host.querySelector('[data-editor-unavailable="true"]')
    for (let i = 0; i < 20 && !ready(); i += 1) await settle(10)
    const quill = ref.current?.getEditor()
    if (expectEditor) jest.spyOn(quill, 'scrollSelectionIntoView').mockImplementation(() => {})
    return {
      host, quill, onChange, onManualSave, rerender,
      last: async () => { await settle(120); return String(onChange.mock.calls.at(-1)?.[0] ?? '') },
      unmount: async () => { await act(async () => root.unmount()); host.remove() },
    }
  }

  const embedCount = (quill: any): number =>
    quill.getContents().ops.filter((op: any) => op.insert?.articleblock).length
  /** Позиция текста в документе с учётом вставок: каждая занимает один символ. */
  const indexOf = (quill: any, text: string): number => {
    let at = 0
    for (const op of quill.getContents().ops) {
      const found = typeof op.insert === 'string' ? op.insert.indexOf(text) : -1
      if (found >= 0) return at + found
      at += typeof op.insert === 'string' ? op.insert.length : 1
    }
    throw new Error(`Нет текста: ${text}`)
  }
  const blockIndex = (quill: any, order: number): number => {
    let at = 0
    let seen = -1
    for (const op of quill.getContents().ops) {
      if (op.insert?.articleblock) { seen += 1; if (seen === order) return at }
      at += typeof op.insert === 'string' ? op.insert.length : 1
    }
    throw new Error(`Нет блока ${order}`)
  }

  it('правка абзаца не меняет таблицу, FAQ и их места', async () => {
    const editor = await mount(ARTICLE)
    try {
      await act(async () => editor.quill.insertText(indexOf(editor.quill, 'Туман'), 'Утро. ', {}, 'user'))
      const saved = await editor.last()
      expect(saved).toBe(ARTICLE.replace('Туман', 'Утро. Туман'))
      const again = await mount(saved)
      try {
        await act(async () => again.quill.insertText(indexOf(again.quill, 'Утро. '), 'Раннее ', {}, 'user'))
        expect(await again.last()).toBe(saved.replace('Утро.', 'Раннее Утро.'))
      } finally { await again.unmount() }
    } finally { await editor.unmount() }
  })

  it.each([
    ['сетка фото', '<div class="img-row-2"><p><img src="https://metravel.by/a.jpg" alt="А" /></p><p><img src="https://metravel.by/b.jpg" alt="Б" /></p></div>'],
    ['абзац с раскладкой фото', '<p class="figure-portrait"><img src="https://metravel.by/a.jpg" alt="А" width="3" height="4" /></p>'],
    ['figure', '<figure class="img-float-left"><img src="https://metravel.by/a.jpg" alt="А" /><figcaption>Замок</figcaption></figure>'],
    ['details вне FAQ', '<details><summary>Вопрос</summary><p>Ответ</p></details>'],
    ['таблица без обёртки', '<table><tbody><tr><th scope="row">А</th><td colspan="2">Б<br />В <span id="x"></span></td></tr></tbody></table>'],
  ])('%s проходит редактор без изменений', async (_name, block) => {
    const editor = await mount(`<p>До</p>${block}<p>После</p>`)
    try {
      await act(async () => editor.quill.insertText(indexOf(editor.quill, 'После'), '!', {}, 'user'))
      expect(await editor.last()).toBe(`<p>До</p>${block}<p>!После</p>`)
    } finally { await editor.unmount() }
  })

  it('статья из одного FAQ открывается и сохраняется без лишних абзацев', async () => {
    const editor = await mount(FAQ)
    try {
      expect(embedCount(editor.quill)).toBe(1)
      expect(serialize(editor.quill.root)).toBe(FAQ)
      await settle(120)
      expect(editor.onChange).not.toHaveBeenCalled()
    } finally { await editor.unmount() }
  })

  it('удалённый автором блок не возвращается, отмена и повтор работают', async () => {
    const editor = await mount(ARTICLE)
    try {
      await act(async () => editor.quill.deleteText(blockIndex(editor.quill, 1), 1, 'user'))
      expect(await editor.last()).toBe(ARTICLE.replace(FAQ, ''))
      await act(async () => editor.quill.deleteText(blockIndex(editor.quill, 0), 1, 'user'))
      expect(parse(await editor.last()).querySelector('table')).toBeNull()
      await act(async () => editor.quill.getModule('history').undo())
      expect(await editor.last()).toBe(ARTICLE)
      await act(async () => editor.quill.getModule('history').redo())
      expect(parse(await editor.last()).querySelector('table, details')).toBeNull()
    } finally { await editor.unmount() }
  })

  it('скопированный блок вставляется целиком, поддельный — очищенным', async () => {
    const editor = await mount(ARTICLE)
    try {
      const { html } = editor.quill.getModule('clipboard').onCopy({ index: blockIndex(editor.quill, 0), length: 1 }, false)
      await act(async () => editor.quill.clipboard.onPaste({ index: indexOf(editor.quill, 'Конец'), length: 0 }, { html, text: '' }))
      const doc = parse(await editor.last())
      expect(doc.querySelectorAll('.travel-article-answer')).toHaveLength(2)
      expect(doc.querySelectorAll('.travel-article-answer')[1].outerHTML).toBe(parse(SUMMARY).body.innerHTML)

      const hostile = '<table><tbody><tr><td onclick="x()">Я<img src="x" onerror="x()"><script>x()</script>' +
        '<a href="javascript:x()">ссылка</a></td></tr></tbody></table>'
      const forged = `<div class="ql-article-block" data-article-block="${encodeURIComponent(hostile)}"></div>`
      await act(async () => editor.quill.clipboard.onPaste({ index: indexOf(editor.quill, 'Конец'), length: 0 }, { html: forged, text: '' }))
      expect(await editor.last()).not.toMatch(/onclick|onerror|javascript:|<script/)
      expect(editor.quill.root.innerHTML).not.toMatch(/onclick|onerror|javascript:|<script/)
    } finally { await editor.unmount() }
  })

  it('чужая таблица из буфера не склеивается в строку', async () => {
    const editor = await mount('<p>Текст</p>')
    try {
      await act(async () => editor.quill.clipboard.onPaste({ index: 0, length: 0 }, {
        html: '<table><tbody><tr><td>Один</td><td>Два</td></tr></tbody></table>', text: 'Один Два',
      }))
      expect(Array.from(parse(await editor.last()).querySelectorAll('td'), (td) => td.textContent)).toEqual(['Один', 'Два'])
    } finally { await editor.unmount() }
  })

  it('изменения в показе блока не попадают в статью', async () => {
    const editor = await mount(ARTICLE)
    try {
      await act(async () => {
        editor.quill.root.querySelector('details')!.setAttribute('open', '')
        editor.quill.root.querySelector('td')!.textContent = 'подмена'
      })
      await settle()
      expect(serialize(editor.quill.root)).toBe(ARTICLE)
      expect(editor.quill.root.querySelector('.ql-article-block > [inert]')).not.toBeNull()
    } finally { await editor.unmount() }
  })

  it('возврат своего значения от формы не вставляет текст заново, новое значение принимается', async () => {
    const editor = await mount(ARTICLE)
    try {
      const setContents = jest.spyOn(editor.quill, 'setContents')
      await act(async () => editor.quill.insertText(indexOf(editor.quill, 'Туман'), 'Утро. ', {}, 'user'))
      await editor.rerender(await editor.last())
      await settle(20)
      expect(setContents).not.toHaveBeenCalled()
      await editor.rerender(`<p>Новое</p>${FAQ}`)
      await settle(20)
      expect(serialize(editor.quill.root)).toBe(`<p>Новое</p>${FAQ}`)
    } finally { await editor.unmount() }
  })

  it('если блок не вошёл в редактор, правка закрывается, а тело остаётся исходным', async () => {
    const Quill = (window as any).Quill
    const Clipboard = Quill.import('modules/clipboard')
    const convert = jest.spyOn(Clipboard.prototype, 'convert').mockImplementation(function (this: any) {
      const Delta = Quill.import('delta')
      return new Delta().insert('Сплющенный текст\n')
    })
    const editor = await mount(ARTICLE, false)
    try {
      expect(editor.host.querySelector('[data-editor-unavailable="true"]')).not.toBeNull()
      expect(editor.host.querySelector('.ql-editor')).toBeNull()
      const label = require('@/i18n').translate('shared:components.article.ArticleEditorWebChrome.sohranit_puteshestvie_4f9a9f2f')
      await act(async () => editor.host.querySelector<HTMLElement>(`[aria-label="${label}"]`)!.click())
      expect(editor.onManualSave).toHaveBeenCalledWith(ARTICLE)
      expect(editor.onChange).not.toHaveBeenCalled()
    } finally { convert.mockRestore(); await editor.unmount() }
  })

  it('FAQ внутри списка не расплющивается молча: правка закрывается', async () => {
    const editor = await mount('<ol><li><details><summary>Вопрос</summary><p>Ответ</p></details></li></ol>', false)
    try {
      expect(editor.host.querySelector('[data-editor-unavailable="true"]')).not.toBeNull()
      expect(editor.onChange).not.toHaveBeenCalled()
    } finally { await editor.unmount() }
  })

  it('вложенные пустые span в блоке не закрывают правку', async () => {
    const editor = await mount('<details><summary>Вопрос</summary><p>Ответ<span><span></span></span></p></details>')
    try {
      expect(serialize(editor.quill.root)).toBe('<details><summary>Вопрос</summary><p>Ответ</p></details>')
    } finally { await editor.unmount() }
  })

  it('запасные входы сохраняют блоки или закрывают правку', () => {
    const host = document.createElement('div')
    document.body.appendChild(host)
    const quill = new (window as any).Quill(host)
    const remountQuill = jest.fn()
    helpers.ensureQuillContent({ editor: quill, html: ARTICLE, remountQuill })
    expect(serialize(quill.root)).toBe(ARTICLE)
    expect(remountQuill).not.toHaveBeenCalled()

    const refs = {
      pendingTimeoutRef: { current: null }, pendingIdleRef: { current: null }, pendingRafRef: { current: null },
      attemptRef: { current: 0 }, lastForceSyncedContentRef: { current: '' }, lastSanitizedForceSyncRef: { current: null },
    }
    const retire = jest.fn()
    const quillRef = { current: { getEditor: () => quill, retire } }
    quill.setText('', 'silent')
    lifecycle.syncInitialQuillContent({ next: ARTICLE, quillRef, refs })
    expect(serialize(quill.root)).toBe(ARTICLE)
    expect(retire).not.toHaveBeenCalled()

    quill.setText('', 'silent')
    jest.spyOn(quill.clipboard, 'dangerouslyPasteHTML').mockImplementation(() => quill.setText('плоско', 'silent'))
    lifecycle.syncInitialQuillContent({ next: FAQ, quillRef, refs })
    expect(retire).toHaveBeenCalledTimes(1)
    quill.setText('', 'silent')
    helpers.ensureQuillContent({ editor: quill, html: ARTICLE, remountQuill })
    expect(remountQuill).toHaveBeenCalledTimes(1)
    host.remove()
  })

  it('якорь заголовка остаётся на заголовке, и сводка-подборка узнаётся', async () => {
    const { splitTravelArticleAnswer } = require('@/components/travel/details/travelArticleAnswerMarkup')
    const names = ['bay', 'river', 'hill']
    const body = `<div class="travel-article-answer"><ul>${names.map((id) => `<li><a href="#travel-answer-${id}">${id}</a></li>`).join('')}</ul></div>` +
      names.map((id) => `<h2 id="travel-answer-${id}">Место ${id}</h2><p>Текст ${id}</p>`).join('')
    const editor = await mount(body)
    try {
      await act(async () => editor.quill.insertText(indexOf(editor.quill, 'Текст river'), '!', {}, 'user'))
      expect(await editor.last()).toBe(body.replace('Текст river', '!Текст river'))
      expect(splitTravelArticleAnswer(await editor.last()).answer?.kind).toBe('collection')
      // Разрыв заголовка копирует формат: якорь один, у первой части.
      await act(async () => editor.quill.insertText(indexOf(editor.quill, 'Место bay') + 5, '\n',
        editor.quill.getFormat(indexOf(editor.quill, 'Место bay'), 0), 'user'))
      expect(await editor.last()).toContain('<h2 id="travel-answer-bay">Место</h2><h2> bay</h2>')
      // Заголовок, ставший абзацем, якорь не держит.
      await act(async () => editor.quill.formatLine(indexOf(editor.quill, 'Место hill'), 1, 'header', false, 'user'))
      expect(await editor.last()).toContain('<p>Место hill</p>')
      expect(await editor.last()).not.toContain('data-heading-id')
    } finally { await editor.unmount() }
  })

  it('ручное сохранение не превращает ссылку внутри FAQ в плеер', () => {
    const { normalizeArticleEditorHtmlForOutput } = require('@/components/article/articleEditorConfig')
    const link = '<p><a href="https://youtu.be/dQw4w9WgXcQ">Видео</a></p>'
    const faq = `<details><summary>Есть видео?</summary>${link}</details>`
    const saved = normalizeArticleEditorHtmlForOutput(`${faq}${link}`)
    expect(saved.startsWith(faq)).toBe(true)
    expect(saved.slice(faq.length)).toContain('<iframe')
  })

  it('запись на сервер не меняет блоки, прошедшие редактор', () => {
    const { sanitizeRichText } = require('@/utils/sanitizeRichText')
    const body = '<table><tbody><tr><th scope="row" colspan="2" rowspan="3">Связь</th>' +
      '<td colspan="2" rowspan="3"><a href="tel:+375173538739" rel="noopener noreferrer">+375</a></td></tr></tbody></table>' + FAQ
    expect(sanitize(body)).toBe(body)
    expect(sanitizeRichText(sanitize(body))).toBe(body)
  })

  it('перенос строки между соседними блоками не становится пустым абзацем', async () => {
    const qa = (n: number) => `<details><summary>Вопрос ${n}</summary><p>Ответ ${n}</p></details>`
    const editor = await mount(`<p>До</p>\n${qa(1)}\n${qa(2)}\n\n  ${FAQ}\n<p>После</p>`)
    try {
      await act(async () => editor.quill.insertText(indexOf(editor.quill, 'После'), '!', {}, 'user'))
      const saved = await editor.last()
      expect(saved).toBe(`<p>До</p>${qa(1)}${qa(2)}${FAQ}<p>!После</p>`)
      const again = await mount(saved)
      try {
        await act(async () => again.quill.insertText(indexOf(again.quill, '!После'), '!', {}, 'user'))
        expect(await again.last()).toBe(saved.replace('!После', '!!После'))
      } finally { await again.unmount() }
    } finally { await editor.unmount() }
  })

  it('пересозданный из разметки узел блока не сохраняется пустым', async () => {
    const editor = await mount(`<p>До</p>${SUMMARY}<p>После</p>`)
    try {
      const root = editor.quill.root.cloneNode(true) as HTMLElement
      expect(serialize(root)).toBe(`<p>До</p>${SUMMARY}<p>После</p>`)
    } finally { await editor.unmount() }
  })
})
