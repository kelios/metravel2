import { tokenizeHtml } from '@/utils/htmlTokens'

function isRetiredEntry(href: string): boolean {
  try {
    const url = new URL(href, 'https://metravel.by')
    return (url.origin === 'https://metravel.by' || url.origin === 'http://metravel.by') &&
      url.pathname.replace(/\/$/, '') === '/travels/create'
  } catch {
    return false
  }
}

/** Remove only the obsolete signup URL from the closed giveaway instructions. */
export function removeRetiredGiveawayEntry(html: string): string {
  let linkStart: number | null = null
  let copied = 0
  let result = ''
  for (const token of tokenizeHtml(html)) {
    if (token.kind === 'start' && token.name === 'a') {
      const href = token.attrs.find(attr => attr.name === 'href')?.value
      linkStart = href && isRetiredEntry(href) ? token.start : null
    } else if (token.kind === 'end' && token.name === 'a' && linkStart !== null) {
      result += html.slice(copied, linkStart)
      copied = token.end
      linkStart = null
    }
  }
  return result + html.slice(copied)
}
