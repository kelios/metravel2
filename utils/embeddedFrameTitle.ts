import { getAttribute, rewriteStartTags, setAttribute } from '@/utils/htmlTokens'
import { translate as i18nT } from '@/i18n'

function titleForEmbedSrc(src: string): string {
  const value = String(src || '')
  if (/youtu\.?be|youtube\.com/i.test(value)) {
    return i18nT('travel:components.travel.details.sections.LazyYouTubeSection.youtube_video_2e756db5')
  }
  if (/instagram\.com/i.test(value)) {
    return i18nT('shared:components.iframe.InstagramEmbed.instagram_post_a443d081')
  }
  if (/vimeo\.com/i.test(value)) return i18nT('sharedStatic:embed.vimeo')
  if (/rutube\.ru/i.test(value)) return i18nT('sharedStatic:embed.rutube')
  if (/vk\.com|vkvideo\.ru/i.test(value)) return i18nT('sharedStatic:embed.vk')
  return i18nT('sharedStatic:embed.video')
}

/** Iframe без title не проходит проверку доступности. Подпись берётся из адреса. */
export function ensureEmbeddedFrameTitles(html: string): string {
  if (!html || !/<iframe\b/i.test(html)) return html
  return rewriteStartTags(html, ['iframe'], (tag) => {
    const current = getAttribute(tag.attrs, 'title')
    if (current && current.trim()) return false
    setAttribute(tag.attrs, 'title', titleForEmbedSrc(getAttribute(tag.attrs, 'src') ?? ''))
    return undefined
  })
}
