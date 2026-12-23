import type { Href } from 'expo-router';
import { buildTravelPath } from '@/utils/routePaths';
import { routes } from '@/utils/routes';

const validUserId = (id: number) => Number.isSafeInteger(id) && id > 0;
export const profileMessageHref = (id: number): Href | null =>
  validUserId(id) ? `/messages?userId=${encodeURIComponent(id)}` as Href : null;
export const subscribedProfileHref = (id: number): Href | null =>
  validUserId(id) ? routes.user(id) : null;

const containsControl = (value: string) => [...value].some(char => {
  const code = char.charCodeAt(0);
  return code < 32 || code === 127;
});

const PERCENT_ESCAPE = /%[\da-f]{2}/i
const MAX_DECODE_PASSES = 4

// The same bounded nested-decode policy as internal auth redirects (#4520).
// Reject if another structural layer could remain after the final pass.
const validateLayers = (value: string, valid: (layer: string) => boolean): boolean => {
  let layer = value
  for (let pass = 0; pass <= MAX_DECODE_PASSES; pass += 1) {
    if (!valid(layer)) return false
    if (!PERCENT_ESCAPE.test(layer)) return pass > 0 || !layer.includes('%')
    try {
      const decoded = decodeURIComponent(layer)
      if (decoded === layer) return true
      layer = decoded
    } catch { return false }
  }
  return false
}

/** A subscription card may navigate only to an internal, valid travel detail path. */
export function subscribedTravelHref(value: string): string | null {
  if (containsControl(value)) return null
  const raw = value.trim()
  const pathname = raw.split(/[?#]/, 1)[0]
  const match = /^\/travels\/([^/]+)\/?$/.exec(pathname)
  if (!match || pathname.includes(' ') || !validateLayers(raw, layer => !layer.includes('\\') && !containsControl(layer))) return null
  if (!validateLayers(match[1], segment =>
    !segment.includes('/') && !segment.includes('\\') && !containsControl(segment)
    && !['.', '..'].includes(segment.trim()) && Boolean(buildTravelPath(segment)))) return null
  // Keep the original internal return/source context and anchor, without rewriting percent escapes.
  return raw
}
