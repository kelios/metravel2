// #4418: раскладка картинок тела статьи — одна для полного рендера
// (`htmlTransform.prepareStableContentHtml`) и для серверного острова
// (`articleBodyIsland.ts`). Подмена острова полным рендером не двигает текст,
// только если у обоих одна структура: абзац «фото + подпись» разделён, группы,
// обтекание и рамки кадра на месте. Без неё статья 201 росла на 1075 px
// под читателем (CLS 0.89).

import { getAttribute, removeAttribute, rewriteStartTags, setAttribute, type HtmlAttribute } from '@/utils/htmlTokens'
import { applySmartImageLayout } from '@/utils/richTextImageLayout'
import {
  applyRichTextImageReserveSize,
  applyRichTextImageReserveStyle,
  resolveRichTextImageReserve,
  type RichTextImageReserve,
} from '@/utils/richTextImageReserve'
import { decorateRichImageFrames } from '@/components/travel/stableContent/richImageFrames'

const INTRINSIC_RESERVE = 'data-article-body-intrinsic-reserve'

/**
 * Запоминает пропорции файла из манифеста до раскладки. Раскладка выбирает
 * вариант по резерву из разметки автора, а пропорции файла ставятся после неё:
 * портрет из манифеста не меняет сетку и обтекание статьи.
 */
export const markArticleBodyIntrinsicReserve = (attrs: HtmlAttribute[], intrinsic: RichTextImageReserve | undefined): boolean => {
  removeAttribute(attrs, INTRINSIC_RESERVE)
  if (!intrinsic) return false
  setAttribute(attrs, INTRINSIC_RESERVE, `${intrinsic.width}/${intrinsic.height}`)
  return true
}

const applyIntrinsicBodyGeometry = (html: string): string =>
  rewriteStartTags(html, ['img'], ({ attrs }) => {
    const intrinsic = getAttribute(attrs, INTRINSIC_RESERVE)
    if (intrinsic == null) return
    removeAttribute(attrs, INTRINSIC_RESERVE)
    const [width, height] = intrinsic.split('/')
    const old = resolveRichTextImageReserve(attrs)
    // Запасной резерв острова уступает пропорции файла (`auto W/H`), полного рендера — нет.
    const oldRules = [`aspect-ratio:${old.width}/${old.height}`, `aspect-ratio:auto ${old.width}/${old.height}`]
    const style = getAttribute(attrs, 'style') ?? ''
    setAttribute(attrs, 'style', style.split(';').filter((rule) => !oldRules.includes(rule)).join(';'))
    const reserve = { width, height, declared: true }
    applyRichTextImageReserveStyle(attrs, reserve)
    applyRichTextImageReserveSize(attrs, reserve)
  })

/** Группы, обтекание, рамки кадра и пропорции файла — по уже зарезервированным `<img>`. */
export const layoutArticleBodyImages = (html: string, hasIntrinsic: boolean): string => {
  const layout = applySmartImageLayout(html)
  return decorateRichImageFrames(hasIntrinsic ? applyIntrinsicBodyGeometry(layout) : layout)
}
