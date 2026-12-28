import { translate as i18nT } from '@/i18n'
import { isArticleBlockElement } from '@/utils/articleBlockMarkup'
import { sanitizeArticleEditorHtml } from '@/utils/articleEditorSanitize'
import { toInertHtml } from '@/utils/inertHtml'

export const ARTICLE_BLOCK_NAME = 'articleblock'
export const ARTICLE_BLOCK_CLASS = 'ql-article-block'
const ARTICLE_BLOCK_VALUE_ATTRIBUTE = 'data-article-block'

// Исходник блока хранит узел, а не его разметка: внутри показа меняются служебные
// вещи (alt картинок, `open` у details), и в статью они попасть не должны.
const blockValues = new WeakMap<Element, string>()

const decodeBlockValue = (encoded: string | null): string => {
  try { return decodeURIComponent(encoded ?? '') } catch { return '' }
}

const fillMarker = (marker: Element, value: string): void => {
  marker.className = ARTICLE_BLOCK_CLASS
  // Значение закодировано, чтобы замены по строке HTML не меняли его содержимое.
  marker.setAttribute(ARTICLE_BLOCK_VALUE_ATTRIBUTE, encodeURIComponent(value))
}

const readBlockValue = (node: Element): string => {
  const known = blockValues.get(node)
  if (known !== undefined) return known
  const encoded = node.getAttribute(ARTICLE_BLOCK_VALUE_ATTRIBUTE)
  if (encoded !== null) return decodeBlockValue(encoded)
  // Узел пересоздан браузером из разметки: показ — всё, что осталось от блока.
  return sanitizeArticleEditorHtml(node.querySelector(':scope > [inert]')?.innerHTML ?? '')
}

/** Блоки верхнего уровня; обёртку, которую Quill всё равно раскроет, проходим насквозь. */
const findArticleBlocks = (container: Element): Element[] =>
  Array.from(container.children).flatMap((element) => {
    if (isArticleBlockElement(element)) return [element]
    return /^(?:DIV|SECTION|ARTICLE|MAIN)$/.test(element.tagName) ? findArticleBlocks(element) : []
  })

/** Заменяет блоки маркерами, из которых Quill создаёт неделимые вставки. */
export function wrapArticleBlocks(html: string): string {
  const source = String(html ?? '')
  if (typeof DOMParser === 'undefined' || !/<(?:table|details|figure|section|div|p)\b/i.test(source)) return source
  const body = new DOMParser().parseFromString(source, 'text/html').body
  const blocks = findArticleBlocks(body)
  if (!blocks.length) return source
  blocks.forEach((block) => {
    const value = sanitizeArticleEditorHtml(block.outerHTML)
    if (!value) { block.remove(); return }
    const marker = body.ownerDocument.createElement('div')
    fillMarker(marker, value)
    // Перенос строки между двумя вставками Quill принимает за текст и заводит абзац.
    for (const sibling of [block.previousSibling, block.nextSibling]) {
      if (sibling?.nodeType === 3 && !sibling.textContent?.trim()) sibling.remove()
    }
    block.replaceWith(marker)
  })
  return body.innerHTML
}

/** Применяет замену ко всему, кроме содержимого блоков: оно возвращается как было. */
export function mapOutsideArticleBlocks(html: string, transform: (source: string) => string): string {
  const mapped = transform(wrapArticleBlocks(html))
  if (!mapped.includes(ARTICLE_BLOCK_VALUE_ATTRIBUTE)) return mapped
  return mapped.replace(
    new RegExp(`<div class="${ARTICLE_BLOCK_CLASS}" ${ARTICLE_BLOCK_VALUE_ATTRIBUTE}="([^"]*)"></div>`, 'g'),
    (_marker, encoded) => decodeBlockValue(encoded),
  )
}

const listBlockValues = (root: ParentNode): string[] =>
  Array.from(root.querySelectorAll(`.${ARTICLE_BLOCK_CLASS}`), readBlockValue)

/** true — после вставки `html` в редакторе стоят все его блоки, в том же порядке. */
export function hasAllArticleBlocks(root: ParentNode, html: string): boolean {
  if (typeof DOMParser === 'undefined') return true
  const { body } = new DOMParser().parseFromString(wrapArticleBlocks(html), 'text/html')
  // Блок внутри списка или цитаты вставкой не становится: Quill его расплющит.
  if (Array.from(body.querySelectorAll('*')).some(isArticleBlockElement)) return false
  // Вставка чистит значение ещё раз, а вложенные пустые span уходят не за один проход.
  const expected = listBlockValues(body).map(sanitizeArticleEditorHtml)
  const actual = listBlockValues(root)
  return expected.length === actual.length && expected.every((value, index) => value === actual[index])
}

/**
 * Выгружает блоки: в `clone` вместо показа встают метки, а возвращённая функция
 * подставляет на их место исходник. Значения читаются у живых узлов `root`.
 */
export function extractArticleBlocks(root: Element, clone: Element): (html: string) => string {
  const values = listBlockValues(root)
  clone.querySelectorAll(`.${ARTICLE_BLOCK_CLASS}`).forEach((node, index) => {
    node.replaceWith(clone.ownerDocument.createComment(`article-block-${index}`))
  })
  return (html) => html.replace(/<!--article-block-(\d+)-->/g, (_label, index) => values[Number(index)] ?? '')
}

export function createArticleBlockBlot(BlockEmbed: any): any {
  return class ArticleBlock extends BlockEmbed {
    static blotName = ARTICLE_BLOCK_NAME
    static tagName = 'DIV'
    static className = ARTICLE_BLOCK_CLASS

    static create(value: unknown) {
      const node = document.createElement('div')
      // Маркер можно подделать через буфер обмена — значение чистится всегда.
      const source = sanitizeArticleEditorHtml(typeof value === 'string' ? value : '')
      node.className = ARTICLE_BLOCK_CLASS
      node.setAttribute('contenteditable', 'false')
      // Показ внутри inert, поэтому имя для чтения с экрана несёт сама вставка.
      node.setAttribute('role', 'group')
      node.setAttribute('title', i18nT('shared:components.article.articleEditorStructuralBlock.tselnyy_blok_5520a1c3'))
      const view = document.createElement('div')
      view.setAttribute('inert', '')
      view.innerHTML = toInertHtml(source)
      node.appendChild(view)
      blockValues.set(node, source)
      return node
    }

    static value(node: Element) {
      return readBlockValue(node)
    }

    // Копирование внутри редактора возвращает блок целиком, наружу уходит его показ.
    html() {
      const marker = document.createElement('div')
      const source = readBlockValue(this.domNode)
      fillMarker(marker, source)
      marker.innerHTML = toInertHtml(source)
      return marker.outerHTML
    }
  }
}
