import { useSyncExternalStore } from 'react'

import { BREAKPOINTS } from './travelCatalogGeometry'

export const BELARUS_CATALOG_CHROME = {
  shortDesktop: {
    query: `(min-width: ${BREAKPOINTS.DESKTOP}px) and (max-height: 800px)`,
    height: 72,
  },
  shortPhone: {
    query: `(min-width: ${BREAKPOINTS.XS}px) and (max-width: ${BREAKPOINTS.MOBILE - 1}px) and (max-height: 700px)`,
    height: 64,
  },
} as const

export type BelarusCatalogChrome = keyof typeof BELARUS_CATALOG_CHROME | 'regular'

const getRegularChrome = (): BelarusCatalogChrome => 'regular'
const subscribeToRegularChrome = () => () => {}

function getMediaQuery(query: string) {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? window.matchMedia(query)
    : undefined
}

function getBelarusCatalogChrome(): BelarusCatalogChrome {
  if (getMediaQuery(BELARUS_CATALOG_CHROME.shortPhone.query)?.matches) return 'shortPhone'
  if (getMediaQuery(BELARUS_CATALOG_CHROME.shortDesktop.query)?.matches) return 'shortDesktop'
  return 'regular'
}

function subscribeToBelarusCatalogChrome(onChange: () => void) {
  const desktop = getMediaQuery(BELARUS_CATALOG_CHROME.shortDesktop.query)
  const phone = getMediaQuery(BELARUS_CATALOG_CHROME.shortPhone.query)
  desktop?.addEventListener?.('change', onChange)
  phone?.addEventListener?.('change', onChange)
  return () => {
    desktop?.removeEventListener?.('change', onChange)
    phone?.removeEventListener?.('change', onChange)
  }
}

export function useBelarusCatalogChrome(enabled: boolean) {
  return useSyncExternalStore(
    enabled ? subscribeToBelarusCatalogChrome : subscribeToRegularChrome,
    enabled ? getBelarusCatalogChrome : getRegularChrome,
    getRegularChrome,
  )
}
