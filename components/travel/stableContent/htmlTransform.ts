import { Platform } from 'react-native'
import { articleBodySizesForClasses } from '@/components/travel/stableContent/articleBodySlots'

import { normalizeArticleEditorHtmlForInput } from '@/components/article/articleEditorConfig'
import type { ArticleBodyMediaIndex } from '@/components/travel/stableContent/articleBodyMedia'
import {
  bodyManifestImageReserve,
  buildArticleBodyResponsiveImage,
  buildExternalImageUrl,
  currentSlotWidths,
} from '@/components/travel/stableContent/articleBodyImageUrls'
import { sanitizeRichText } from '@/utils/sanitizeRichText'
import { guardServerSafeHtml } from '@/utils/serverSafeHtml'
import {
  getAttribute,
  removeAttribute,
  rewriteStartTags,
  setAttribute,
} from '@/utils/htmlTokens'
import { markArticleBodyIntrinsicReserve } from '@/components/travel/stableContent/articleBodyLayout'
import {
  escapeHtmlAttr,
  replaceArticleBodyInstagramEmbeds,
  structureArticleBody,
} from '@/components/travel/stableContent/articleBodyStructure'
import { applyRichTextImageAlt } from '@/utils/richTextImageAlt'
import {
  applyRichTextImageReserveSize,
  applyRichTextImageReserveStyle,
  resolveRichTextImageReserve,
} from '@/utils/richTextImageReserve'

// #3408: адреса картинок тела строит `articleBodyImageUrls.ts` — тот же
// построитель берёт серверный остров. Публичные имена остаются доступны отсюда.
export { buildExternalImageUrl } from '@/components/travel/stableContent/articleBodyImageUrls'

export { hasIframe, isYouTubeEmbedUrl } from '@/components/travel/stableContent/articleBodyStructure'

export const isInstagramEmbedUrl = (src: string) => /instagram\.com/i.test(src)

const stripDangerousTags = (html: string) =>
  html.replace(/<script[\s\S]*?<\/script>/gi, '').replace(/<style[\s\S]*?<\/style>/gi, '')

// #3202: атрибуты читаются и меняются по разобранному тегу. Раньше здесь стояли
// регулярки по строке тега, и `src="` в хвосте значения `alt` принимался за `src`:
// замена сдвигала кавычки, и текст из `class` становился атрибутом `onerror`.
const normalizeImgTags = (html: string, media: ArticleBodyMediaIndex | null) => {
  let hasIntrinsic = false
  const markup = rewriteStartTags(html, ['img'], ({ attrs }, _html, context) => {
    const src = getAttribute(attrs, 'src') ?? ''
    const intrinsic = Platform.OS === 'web' ? bodyManifestImageReserve(attrs, media, context) : undefined
    if (markArticleBodyIntrinsicReserve(attrs, intrinsic)) hasIntrinsic = true
    const responsive = src ? buildArticleBodyResponsiveImage(src, media, currentSlotWidths()) : null
    const optimizedSrc = responsive?.src ?? (src ? buildExternalImageUrl(src) || src : src)
    // #3414: резерв места считает общий модуль — его же берёт серверный остров.
    const reserve = resolveRichTextImageReserve(attrs)
    applyRichTextImageReserveStyle(attrs, reserve)
    if (optimizedSrc) setAttribute(attrs, 'src', escapeHtmlAttr(optimizedSrc))
    else removeAttribute(attrs, 'src')
    for (const name of ['srcset', 'sizes']) removeAttribute(attrs, name)

    // Пустой `srcSet` — это не «забыли построить», а класс без лестницы (#1233).
    // Атрибуты в таком случае не выводим: `srcset=""` браузер трактует как
    // кандидатов нет и в части движков гасит `src`.
    if (responsive?.srcSet) {
      attrs.push({ name: 'srcset', value: escapeHtmlAttr(responsive.srcSet) })
      attrs.push({ name: 'sizes', value: escapeHtmlAttr(articleBodySizesForClasses(context?.ancestorClasses, context?.inImageParagraphRun)) })
    }
    applyRichTextImageReserveSize(attrs, reserve)
    for (const name of ['decoding', 'fetchpriority', 'loading']) removeAttribute(attrs, name)

    // #3237: подпись автора или пустой `alt` — тот же контракт, что у серверного HTML.
    applyRichTextImageAlt(attrs)

    attrs.push({ name: 'loading', value: 'lazy' }, { name: 'decoding', value: 'async' }, { name: 'fetchpriority', value: 'low' })
  }, { imageContext: true })
  return { markup, hasIntrinsic }
}

export type PrepareStableContentHtmlOptions = {
  // true — html уже canonical rich_text.*.safe_html с бэка (#709): полный
  // normalize+sanitize pipeline не запускается, остаётся только дешёвый guard.
  serverSanitized?: boolean
  /**
   * #1256: индекс `media.article_body`. Без него картинки тела адресуются прежним
   * клиентским способом — это штатный фолбэк, а не деградация: у статей со старым
   * payload и на экранах вне travel манифеста нет вовсе.
   */
  articleBodyMedia?: ArticleBodyMediaIndex | null
}

export const prepareStableContentHtml = (html: string, options?: PrepareStableContentHtmlOptions) => {
  const serverSanitized = options?.serverSanitized === true
  const normalizedEmbeds = serverSanitized
    ? guardServerSafeHtml(html)
    : normalizeArticleEditorHtmlForInput(html)
  const isWeb = Platform.OS === 'web' || typeof document !== 'undefined'
  const instagramSafeHtml = replaceArticleBodyInstagramEmbeds(normalizedEmbeds, isWeb)
  const safe = serverSanitized ? instagramSafeHtml : sanitizeRichText(instagramSafeHtml)
  const images = normalizeImgTags(stripDangerousTags(safe), options?.articleBodyMedia ?? null)
  return structureArticleBody(images.markup, images.hasIntrinsic)
}
