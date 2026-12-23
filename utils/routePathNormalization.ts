/** Preserve encoded pathname and internal slashes; never decode query or hash. */
export function normalizeNoQueryPath(value: string): string {
  return value.split(/[?#]/, 1)[0].trim()
}

/** Client head ownership: preserve root/index alias and trailing slash trim. */
export function normalizeCanonicalPath(value: string): string {
  const raw = normalizeNoQueryPath(String(value || '/')) || '/'
  const trimmed = raw.length > 1 ? raw.replace(/\/+$/, '') : raw
  return trimmed === '/index' ? '/' : trimmed
}

/** Contact referrer history accepts only rooted, non-protocol-relative paths. */
export function normalizeNavigationPath(value: unknown, maxLength: number): string | null {
  if (typeof value !== 'string') return null
  const path = normalizeNoQueryPath(value)
  if (!path.startsWith('/') || path.startsWith('//')) return null
  return path.slice(0, maxLength)
}

/** Breadcrumb links retain query/hash and external URL compatibility. */
export function normalizeBreadcrumbPath(path: string): string {
  if (!path) return '/'
  if (path.startsWith('http')) return path
  return path.startsWith('/') ? path : `/${path}`
}

// app/+html.tsx stays self-contained: it trims before splitting, has no
// /index alias and converts repeated slash-only input to '/'. Not the same
// policy as client head ownership, so do not substitute it blindly.
