// Серверный остров тела статьи (`TravelDescription` → `TravelDescriptionHtml`):
// разметка до полного рендера, одинаковая на сервере и в первом клиентском проходе.
//
// #3408: адреса картинок — те же ступени, что у полного рендера.
// #3414: резерв места — тот же, что у полного рендера.
// #4418: та же структура (`articleBodyStructure.ts`). Без неё подмена острова
// меняла разметку под читателем: абзац «фото + подпись» делился, группы и рамки
// кадра добавляли отступы — статья 201 росла на 1075 px, CLS 0.89 на 390 px;
// живые iframe YouTube/Instagram становились фасадами ниже ростом.

import type { ArticleBodyMediaIndex } from '@/components/travel/stableContent/articleBodyMedia'
import { articleBodySizesForClasses } from '@/components/travel/stableContent/articleBodySlots'
import {
  bodyManifestImageReserve,
  buildArticleBodyIslandImageSources,
} from '@/components/travel/stableContent/articleBodyImageUrls'
import { markArticleBodyIntrinsicReserve } from '@/components/travel/stableContent/articleBodyLayout'
import {
  replaceArticleBodyInstagramEmbeds,
  structureArticleBody,
} from '@/components/travel/stableContent/articleBodyStructure'
import { getAttribute, rewriteStartTags, setAttribute } from '@/utils/htmlTokens'
import { toInertHtml, type InertHtml } from '@/utils/inertHtml'
import type { DeferredImageSources, DeferredImageSourcesResolver } from '@/utils/inertHtmlDeferredImages'
import { applyRichTextImageAlt } from '@/utils/richTextImageAlt'
import { groupInlinePhotoFlow } from '@/utils/richTextImageLayoutPhotoFlow'
import {
  applyRichTextImageReserveSize,
  applyRichTextImageReserveStyle,
  resolveRichTextImageReserve,
} from '@/utils/richTextImageReserve'

type IslandSources = (src: string) => DeferredImageSources | null

/** Адреса зависят только от `src`: каждый считается один раз на остров. */
const islandSourcesBySrc = (media: ArticleBodyMediaIndex | null): IslandSources => {
  const cache = new Map<string, DeferredImageSources | null>()
  return (src) => {
    if (!cache.has(src)) cache.set(src, buildArticleBodyIslandImageSources(src, media))
    return cache.get(src) ?? null
  }
}

/**
 * Резерв места и `sizes` ставятся по разметке автора, до раскладки: её классы
 * (обтекание, группы) полный рендер при выборе `sizes` ещё не видит. Запасной
 * резерв уступает пропорции файла средствами CSS — скрипта у острова нет.
 */
const reserveIslandImages = (html: string, media: ArticleBodyMediaIndex | null, sourcesOf: IslandSources) => {
  let hasIntrinsic = false
  const markup = rewriteStartTags(html, ['img'], ({ attrs }, _html, context) => {
    if (markArticleBodyIntrinsicReserve(attrs, bodyManifestImageReserve(attrs, media, context))) hasIntrinsic = true
    const reserve = resolveRichTextImageReserve(attrs)
    applyRichTextImageReserveStyle(attrs, reserve, { naturalRatioAfterLoad: true })
    applyRichTextImageReserveSize(attrs, reserve)
    // #3237: подпись автора или пустой `alt`.
    applyRichTextImageAlt(attrs)
    const src = getAttribute(attrs, 'src')
    if (src && sourcesOf(src)?.srcSet) {
      setAttribute(attrs, 'sizes', articleBodySizesForClasses(context?.ancestorClasses, context?.inImageParagraphRun))
    }
  }, { imageContext: true })
  return { markup, hasIntrinsic }
}

const islandImageSources = (sourcesOf: IslandSources): DeferredImageSourcesResolver => (src, attrs) => {
  const own = sourcesOf(src)
  const sizes = getAttribute(attrs, 'sizes')
  return own?.srcSet && sizes ? { ...own, sizes } : own
}

/**
 * Порядок шагов — как у `prepareStableContentHtml` для серверного `safe_html` на web:
 * guard, фасады Instagram, картинки, структура, затем `groupInlinePhotoFlow`, как в
 * `StableContent.web`. Отличаются только адреса и резерв картинок: остров не знает
 * вьюпорта и откладывает адреса до LCP-фото.
 */
export const buildArticleBodyIslandHtml = (html: string, media: ArticleBodyMediaIndex | null): InertHtml => {
  const sourcesOf = islandSourcesBySrc(media)
  const embeds = replaceArticleBodyInstagramEmbeds(toInertHtml(html), true)
  const images = reserveIslandImages(embeds, media, sourcesOf)
  return toInertHtml(groupInlinePhotoFlow(structureArticleBody(images.markup, images.hasIntrinsic)), {
    deferImages: { sources: islandImageSources(sourcesOf) },
  })
}
