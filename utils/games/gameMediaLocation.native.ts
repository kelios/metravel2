import { SITE_CANONICAL_ORIGIN } from '@/utils/routePaths'

export function gameMediaLocation(url: string): string {
  return new URL(url, SITE_CANONICAL_ORIGIN).href
}
