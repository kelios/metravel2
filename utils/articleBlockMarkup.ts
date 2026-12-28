import { QUILL_BLOCK_CLASSES } from '@/utils/quillRichText'

/**
 * Блоки тела статьи, которые живут целиком: сводка, таблица, FAQ, раскладки фото.
 *
 * Quill таких структур не умеет и при разборе раскладывает их в абзацы, поэтому
 * редактор вносит их неделимыми вставками. Списки классов повторяют
 * `SEMANTIC_CLASSES` из `metravel/common/rich_text.py` бэкенда: класс, которого нет
 * там, до читателя всё равно не дойдёт.
 */
const ARTICLE_ANSWER_CLASSES = [
  'travel-article-answer',
  ...['distance', 'dog', 'note', 'start', 'time'].map((part) => `travel-article-answer-${part}`),
]

const IMAGE_FIGURE_CLASSES = [
  'figure-landscape', 'figure-portrait', 'img-float-left', 'img-float-right', 'img-single-wide',
]

const IMAGE_GROUP_CLASSES = [
  'img-column-portraits', 'img-editorial-grid', 'img-grid', 'img-grid-balanced', 'img-grid-mixed',
  'img-grid-mixed-reverse', 'img-grid-mixed-stack', 'img-grid-portrait', 'img-grid-quilt', 'img-jrow',
  'img-pair-balanced', 'img-pair-grid', 'img-pair-mixed', 'img-pair-portraits', 'img-portrait-quartet',
  'img-portrait-triptych', 'img-quilt-3', 'img-quilt-4', 'img-row-2', 'img-row-2-balanced',
  'img-row-2-landscape', 'img-row-2-mixed', 'img-row-2-portrait', 'img-stack-landscape',
]

/** Классы, которые редактор обязан сохранить на каждом теге. */
export const ARTICLE_BLOCK_CLASSES: Record<string, string[]> = {
  details: ['faq-item'],
  div: [...ARTICLE_ANSWER_CLASSES, ...IMAGE_GROUP_CLASSES],
  figure: IMAGE_FIGURE_CLASSES,
  p: [...QUILL_BLOCK_CLASSES, ...ARTICLE_ANSWER_CLASSES, ...IMAGE_FIGURE_CLASSES],
  section: ['seo-faq'],
}

/**
 * Атрибуты ячеек. Их читают оба санитайзера пути записи — редактора и
 * `sanitizeRichText`: атрибут, забытый в одном, пропадает из сохранённой статьи.
 */
export const ARTICLE_TABLE_ATTRIBUTES: Record<'th' | 'td', string[]> = {
  th: ['scope', 'colspan', 'rowspan'],
  td: ['colspan', 'rowspan'],
}

const hasClassFrom = (element: Element, classes: readonly string[]): boolean =>
  classes.some((name) => element.classList.contains(name))

/** true — элемент переносится через редактор целиком, а не разбирается на абзацы. */
export function isArticleBlockElement(element: Element): boolean {
  switch (element.tagName) {
    case 'TABLE':
    case 'DETAILS':
    case 'FIGURE':
      return true
    case 'SECTION':
      return element.classList.contains('seo-faq') || element.hasAttribute('data-faq')
    case 'DIV':
      return hasClassFrom(element, ARTICLE_BLOCK_CLASSES.div)
    case 'P':
      return hasClassFrom(element, IMAGE_FIGURE_CLASSES) && element.querySelector('img') !== null
    default:
      return false
  }
}
