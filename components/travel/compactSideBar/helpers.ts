import { DeviceEventEmitter, Platform } from 'react-native'

import type { TravelSectionLink } from '@/components/travel/sectionLinks'
import { normalizeAvatarUrl } from '@/utils/mediaUrl'

export const SIDEBAR_WEATHER_RESERVE_HEIGHT = 188
export const ROUTE_FILE_EXTS = new Set(['gpx', 'kml'])
export const DIVIDER_BEFORE_KEYS = new Set(['recommendation', 'plus', 'map', 'popular'])
export const DIVIDER_SKIP_PREV = new Set(['description', 'recommendation'])

export function webOnly<T extends object>(props: T): T | {} {
  return Platform.OS === 'web' ? props : {}
}

export function resolveAvatar(profile: any, travel: any): string {
  const raw =
    profile?.avatar ??
    travel?.user?.avatar ??
    travel?.avatar ??
    travel?.userAvatar ??
    travel?.user_avatar ??
    travel?.authorAvatar ??
    travel?.author_avatar ??
    null
  return raw ? normalizeAvatarUrl(String(raw)) || '' : ''
}

export function getRouteFileExtension(file?: { ext?: string; original_name?: string }) {
  return String(file?.ext ?? file?.original_name?.split('.').pop() ?? '')
    .toLowerCase()
    .replace(/^\./, '')
}

/** A public basename can identify a route without exposing path-like metadata. */
export function getPublicRouteFileName(file?: { original_name?: string }) {
  const name = typeof file?.original_name === 'string' ? file.original_name.trim() : ''
  if (name.length > 120 || /[\\/:\p{Cc}\p{Cf}]/u.test(name)) return ''
  return name.replace(/\.(?:gpx|kml)$/iu, '').trim()
}

export function pickRouteFile(files: any[]) {
  return files.find((file) => ROUTE_FILE_EXTS.has(getRouteFileExtension(file))) ?? null
}

export function parseViews(travel: any): number | null {
  const raw = travel?.countUnicIpView
  if (raw == null) return null
  const n = Number(raw)
  return Number.isFinite(n) ? n : null
}

export function emitOpenSection(key: string, focus = false) {
  if (Platform.OS === 'web') {
    window.dispatchEvent(new CustomEvent('open-section', { detail: focus ? { key, focus } : { key } }))
  } else {
    DeviceEventEmitter.emit('open-section', key)
  }
}

export function shouldShowDivider(links: TravelSectionLink[], index: number) {
  if (index === 0) return false
  const cur = links[index].key
  const prev = links[index - 1]?.key
  if (!DIVIDER_BEFORE_KEYS.has(cur)) return false
  if (cur === 'map' || cur === 'popular') return true
  return !DIVIDER_SKIP_PREV.has(prev)
}
