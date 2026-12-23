import { translate as t, type TranslationKey } from '@/i18n'
import { normalizeSiteSearchText } from '@/utils/siteSearchQuestCity'

type SearchableMenuItem = { key: string; label: string; accessibilityLabel?: string; hint?: string }

// Only aliases for existing menu identities. These are never navigation entries
// and cannot introduce an unavailable route, privileged action or seasonal item.
const ALIASES: Partial<Record<string, TranslationKey>> = {
  offline: 'navigationStatic:moreSearch.alias.offline',
  settings: 'navigationStatic:moreSearch.alias.settings',
  articles: 'navigationStatic:moreSearch.alias.articles',
  history: 'navigationStatic:moreSearch.alias.history',
  favorites: 'navigationStatic:moreSearch.alias.favorites',
  profile: 'navigationStatic:moreSearch.alias.profile',
  export: 'navigationStatic:moreSearch.alias.export',
  books: 'navigationStatic:moreSearch.alias.books',
  roulette: 'navigationStatic:moreSearch.alias.roulette',
  trips: 'navigationStatic:moreSearch.alias.trips',
  places: 'navigationStatic:moreSearch.alias.places',
  games: 'navigationStatic:moreSearch.alias.games',
  privacy: 'navigationStatic:moreSearch.alias.privacy',
  cookies: 'navigationStatic:moreSearch.alias.privacy',
  terms: 'navigationStatic:moreSearch.alias.rules',
  'community-rules': 'navigationStatic:moreSearch.alias.rules',
  'trip-rules': 'navigationStatic:moreSearch.alias.rules',
  disclaimer: 'navigationStatic:moreSearch.alias.rules',
  contact: 'navigationStatic:moreSearch.alias.contact',
  language: 'navigationStatic:moreSearch.alias.language',
  theme: 'navigationStatic:moreSearch.alias.theme',
}

const normalize = (value: string) => normalizeSiteSearchText(value).replace(/ł/g, 'l')

export function filterMoreMenuItems<T extends SearchableMenuItem>(items: readonly T[], query: string): T[] {
  const tokens = normalize(query).split(' ').filter(Boolean)
  if (tokens.length === 0) return [...items]
  return items.filter(item => {
    const alias = ALIASES[item.key]
    const haystack = normalize([item.label, item.accessibilityLabel, item.hint, alias ? t(alias) : ''].filter(Boolean).join(' '))
    return tokens.every(token => haystack.includes(token))
  })
}
