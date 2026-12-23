import type { Travel } from '@/types/types'
import { escapeHtml } from '@/utils/htmlUtils'
import { htmlToPlainText } from '@/utils/seoText'
import { tokenizeHtml } from '@/utils/htmlTokens'
import { resolveServerRichTextHtml } from '@/utils/serverSafeHtml'
import { getTravelCanonicalUrl } from '@/utils/travelSeo'
import { isPublicPracticalMemoTravel } from './practicalPrintEligibility'
import { resolveTravelAuthoredLocale } from '../details/travelAuthoredLocale'
import { splitTravelArticleAnswer } from '../details/travelArticleAnswerMarkup'
import { translate as t } from '@/i18n'
import { getActiveLocale } from '@/i18n/format'

export type MemoEntry = { key: string; label: string; detail?: string; labelLanguage?: 'ui' }
export type PracticalMemo = {
  title: string
  source: string
  contentLocale?: string
  points: MemoEntry[]
  facts: MemoEntry[]
}

const text = (value: unknown) => typeof value === 'string' ? value.trim() : ''

// The public article API stores coord as latitude,longitude. Do not repair,
// swap or infer missing components; retain the author's coordinate string.
function pointCoordinate(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined
  const parts = value.split(',').map(part => part.trim())
  if (parts.length !== 2 || parts.some(part => !/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(part))) return undefined
  const [lat, lng] = parts.map(Number)
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180 || (lat === 0 && lng === 0)) return undefined
  return parts.join(', ')
}

function articleFacts(travel: Travel): MemoEntry[] {
  const { html } = resolveServerRichTextHtml(travel.rich_text?.description, travel.description)
  // Use only the exact existing visible answer widget, not heuristics over
  // free article prose, FAQ, private point descriptions or image captions.
  const parsed = splitTravelArticleAnswer(html, travel.id)
  const facts: MemoEntry[] = []
  if (parsed?.answer.kind === 'walk') {
    parsed.answer.facts.forEach(({ field, text }, i) => {
      const label = {
        distance: t('travel:articleAnswer.distance'), time: t('travel:articleAnswer.walkTime'),
        dog: t('travel:articleAnswer.dog'), start: t('travel:articleAnswer.start'),
      }[field]
      facts.push({ key: 'fact:' + i, label, detail: text, labelLanguage: 'ui' })
    })
  } else if (parsed?.answer.kind === 'facts') {
    parsed.answer.rows.forEach(({ label, value }, i) => {
      facts.push({ key: 'fact:' + i, label, detail: value.map(segment => segment.text + (segment.href && segment.href !== segment.text ? ' (' + segment.href + ')' : '')).join('') })
    })
  }
  // Recommendation is a separate visible authored section. Only a simple
  // textual structure is eligible; do not extract hidden HTML, embeds, links,
  // or unknown attributes whose visibility cannot be established.
  const recommendation = resolveServerRichTextHtml(travel.rich_text?.recommendation, travel.recommendation).html
  const tokens = tokenizeHtml(recommendation)
  const safe = tokens.every(token => token.kind === 'text' || token.kind === 'comment' ||
    ((token.kind === 'start' || token.kind === 'end') && ['p', 'br', 'strong', 'b', 'em', 'i', 'ul', 'ol', 'li'].includes(token.name) &&
      (token.kind !== 'start' || token.attrs.length === 0)))
  if (safe) {
    const advice = htmlToPlainText(recommendation)
    if (advice) facts.push({ key: 'recommendation', label: t('travel:components.travel.details.sections.TravelDetailsContentSection.rekomendatsii_a20e5eec'), detail: advice, labelLanguage: 'ui' })
  }
  return facts
}

export function buildPracticalMemo(travel: Travel): PracticalMemo | null {
  if (!isPublicPracticalMemoTravel(travel)) return null
  const source = getTravelCanonicalUrl(travel)
  const title = text(travel.name)
  if (!source || !title) return null
  const points: MemoEntry[] = []
  if (Array.isArray(travel.travelAddress)) travel.travelAddress.forEach((point, index) => {
    if (!point || typeof point !== 'object') return
    const raw = point as typeof point & { address?: unknown; coord?: unknown }
    const label = text(raw.address) || text(raw.name)
    if (!label) return
    points.push({ key: 'point:' + index, label, detail: pointCoordinate(raw.coord ?? raw.coords) })
  })
  return { title, source, contentLocale: resolveTravelAuthoredLocale(travel), points, facts: articleFacts(travel) }
}

export function selectPracticalMemo(memo: PracticalMemo, selected: ReadonlySet<string>): PracticalMemo {
  return { ...memo, points: memo.points.filter(row => selected.has(row.key)), facts: memo.facts.filter(row => selected.has(row.key)) }
}

export function renderPracticalMemoHtml(memo: PracticalMemo): string {
  const e = escapeHtml
  const title = t('travel:practicalPrint.title')
  const lang = memo.contentLocale ?? ''
  const rows = (items: MemoEntry[]) => items.map(row => `<li><span class="box" aria-hidden="true"></span><div><strong lang="${e(row.labelLanguage === 'ui' ? getActiveLocale() : lang)}">${e(row.label)}</strong>${row.detail ? `<div lang="${e(lang)}">${e(row.detail)}</div>` : ''}</div></li>`).join('')
  return `<!doctype html><html lang="${e(getActiveLocale())}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${e(title)}</title><style>
@page{size:A4;margin:12mm}body{font:14px/1.45 system-ui,sans-serif;color:#111;max-width:740px;margin:20px auto;padding:0 12px;overflow-wrap:anywhere}h1{font-size:22px}h2{font-size:17px;margin:14px 0 6px}ul{list-style:none;padding:0;margin:0}li{display:flex;gap:8px;margin:6px 0;break-inside:avoid}.box{display:inline-block;width:12px;height:12px;border:1px solid;flex-shrink:0;margin-top:3px}button{padding:10px 18px;font:inherit;cursor:pointer}@media print{body{margin:0;padding:0}button{display:none}} </style></head><body>
<button data-print-action>${e(t('travel:practicalPrint.print'))}</button><h1>${e(title)}</h1><h2 lang="${e(lang)}">${e(memo.title)}</h2>
<p>${e(t('travel:practicalPrint.source'))}: <a href="${e(memo.source)}">${e(memo.source)}</a></p>
${!lang ? `<p>${e(t('travel:practicalPrint.unknownLanguage'))}</p>` : ''}
${memo.points.length ? `<h2>${e(t('travel:practicalPrint.points'))}</h2><ul>${rows(memo.points)}</ul>` : ''}
${memo.facts.length ? `<h2>${e(t('travel:practicalPrint.facts'))}</h2><ul>${rows(memo.facts)}</ul>` : `<p>${e(t('travel:practicalPrint.noSelectedFacts'))}</p>`}
<p>${e(t('travel:practicalPrint.note'))}</p></body></html>`
}
