// #4418: подмена серверного острова полным рендером не двигает статью, только если
// у них одна блочная структура. Прод 20.12.2026, статья 201 на 390 px: абзацы
// «фото + подпись» острова не делились и не получали рамку кадра — тело выросло
// на 1075 px под читателем, CLS 0,89. Сравнение идёт по живым функциям: остров —
// как его строит `TravelDescription`, полный рендер — как `StableContent.web`.
import { Platform } from 'react-native'

import { buildArticleBodyIslandHtml } from '@/components/travel/stableContent/articleBodyIsland'
import { buildArticleBodyMediaIndex, type ArticleBodyMediaIndex } from '@/components/travel/stableContent/articleBodyMedia'
import { prepareStableContentHtml } from '@/components/travel/stableContent/htmlTransform'
import { toInertHtml } from '@/utils/inertHtml'
import { groupInlinePhotoFlow } from '@/utils/richTextImageLayoutPhotoFlow'
import {
  ARTICLE_BODY_DESCRIPTION_IMAGE_URL,
  PROD_ARTICLE_BODY_GROUP,
} from '@/__tests__/fixtures/prodArticleBodyManifest'

const MEDIA = buildArticleBodyMediaIndex(PROD_ARTICLE_BODY_GROUP)
const PHOTO = ARTICLE_BODY_DESCRIPTION_IMAGE_URL
const STORED = 'https://metravel.by/travel-description-image/7351/description/photo.png.webp'
const TEXT = 'Длинный абзац рассказа о дороге, достаточно длинный, чтобы фото рядом с ним обтекалось текстом.'
const YOUTUBE = '<p><iframe src="https://www.youtube.com/embed/dQw4w9WgXcQ" width="560" height="315" allowfullscreen="true"></iframe></p>'
const INSTAGRAM = '<p><iframe src="https://www.instagram.com/p/CRTm_GpnjVR/embed/captioned/" width="540" height="680"></iframe></p>'

const CASES = [
  // Статья 201: подпись автора в том же абзаце, что и фото.
  ['photo and caption in one paragraph', `<p>${TEXT}</p><p><img src="${PHOTO}" alt="Костёл">Костёл святых Петра и Павла.</p><p>${TEXT}</p>`],
  ['consecutive photo paragraphs', `<p>${TEXT}</p><p><img src="${PHOTO}" alt=""></p><p><img src="${STORED}" alt=""></p><p><img src="${PHOTO}" alt=""></p>`],
  ['declared portrait next to text', `<p><img src="${STORED}" width="600" height="900" alt=""></p><p>${TEXT}</p><p>${TEXT}</p>`],
  ['authored float', `<p class="img-float-left"><img src="${STORED}" alt=""></p><p>${TEXT}</p>`],
  ['photo inside a heading', `<h2><img src="${PHOTO}" alt="">Раздел</h2><p>${TEXT}</p>`],
  ['video and post embeds', `<p>${TEXT}</p>${YOUTUBE}<p>${TEXT}</p>${INSTAGRAM}<p>${TEXT}</p>`],
] as const

const withWebViewport = <T,>(width: number, run: () => T): T => {
  const originalOs = Platform.OS
  const originalWidth = window.innerWidth
  Object.defineProperty(Platform, 'OS', { value: 'web', configurable: true })
  Object.defineProperty(window, 'innerWidth', { value: width, configurable: true })
  try {
    return run()
  } finally {
    Object.defineProperty(Platform, 'OS', { value: originalOs, configurable: true })
    Object.defineProperty(window, 'innerWidth', { value: originalWidth, configurable: true })
  }
}

/** Блоки и их классы — то, от чего зависит высота; адреса и резерв кадра сверяют соседние тесты. */
const blockStructure = (html: string): string[] => {
  const host = document.createElement('div')
  host.innerHTML = html
  host.querySelectorAll('noscript').forEach((node) => node.remove())
  const out: string[] = []
  const walk = (element: Element, depth: number) => {
    for (const child of Array.from(element.children)) {
      const classes = (child.getAttribute('class') ?? '').split(/\s+/).filter(Boolean).sort().join('.')
      out.push(`${depth}:${child.tagName.toLowerCase()}${classes ? `.${classes}` : ''}`)
      walk(child, depth + 1)
    }
  }
  walk(host, 0)
  return out
}

const fullRender = (html: string, media: ArticleBodyMediaIndex | null) =>
  toInertHtml(groupInlinePhotoFlow(prepareStableContentHtml(html, { serverSanitized: true, articleBodyMedia: media })))

describe('server island has the block structure of the full render (#4418)', () => {
  it.each(CASES)('%s', (_, html) => {
    for (const media of [null, MEDIA]) {
      const island = blockStructure(buildArticleBodyIslandHtml(html, media))
      for (const width of [390, 1280]) {
        expect(island).toEqual(withWebViewport(width, () => blockStructure(fullRender(html, media))))
      }
    }
  })

  it('splits the authored caption from its photo and frames the photo', () => {
    const host = document.createElement('div')
    host.innerHTML = buildArticleBodyIslandHtml(CASES[0][1], MEDIA)
    host.querySelectorAll('noscript').forEach((node) => node.remove())
    const frame = host.querySelector('p.rich-image-frame')
    expect(frame?.querySelector('img')).not.toBeNull()
    expect(frame?.textContent?.trim()).toBe('')
    expect(frame?.nextElementSibling?.textContent).toBe('Костёл святых Петра и Павла.')
  })

  it('replaces live embeds with the same facades the full render shows', () => {
    const host = document.createElement('div')
    host.innerHTML = buildArticleBodyIslandHtml(CASES[5][1], MEDIA)
    expect(host.querySelector('iframe')).toBeNull()
    expect(host.querySelectorAll('.yt-lite')).toHaveLength(1)
    expect(host.querySelectorAll('.ig-lite')).toHaveLength(1)
  })
})
