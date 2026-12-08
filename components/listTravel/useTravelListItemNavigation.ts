import { useCallback, useContext, useMemo } from 'react'
import { Platform } from 'react-native'
import { router, usePathname } from 'expo-router'

import { HEADER_NAV_ITEMS } from '@/constants/headerNavigation'
import { appendReturnToParam, normalizeInternalReturnPath } from '@/utils/navigationReturnPath'
import { searchCatalogPagePath } from './searchCatalogPage'
import { SearchCatalogPageContext } from './searchCatalogPageContext'

type Props = {
  travelUrl: string
  isMetravel: boolean
  selectable: boolean
  onToggle?: () => void
  /** #3625: полный адрес выдачи (`/search?countries=…`), а не только раздел. */
  resultsReturnPath?: string | null
}

export function useTravelListItemNavigation({
  travelUrl,
  isMetravel,
  selectable,
  onToggle,
  resultsReturnPath = null,
}: Props) {
  const pathname = usePathname()
  const catalogPage = useContext(SearchCatalogPageContext)

  const returnToPath = useMemo(() => {
    if (isMetravel) return '/metravel'
    if (resultsReturnPath) return resultsReturnPath
    const normalizedPathname =
      normalizeInternalReturnPath(pathname) ??
      (Platform.OS === 'web' && typeof window !== 'undefined'
        ? normalizeInternalReturnPath(window.location.pathname)
        : null)
    const navItem = HEADER_NAV_ITEMS.find((item) => !item.external && item.path === normalizedPathname)
    return navItem?.path || ''
  }, [isMetravel, pathname, resultsReturnPath])

  const navigationUrl = useMemo(() => {
    if (!travelUrl) return ''
    return appendReturnToParam(travelUrl, returnToPath)
  }, [returnToPath, travelUrl])

  // Keep the numbered SSR catalogue and its article as separate history documents.
  // Otherwise Back after an explicit return can restore an SPA entry with the
  // right address but without that document's validated route window.
  const usesDocumentNavigation = Platform.OS === 'web' && !selectable && catalogPage !== null &&
    returnToPath === searchCatalogPagePath(catalogPage.page) &&
    navigationUrl.startsWith('/travels/') && Boolean(normalizeInternalReturnPath(navigationUrl))

  const handlePress = useCallback(() => {
    if (selectable) {
      onToggle?.()
      return
    }
    if (!navigationUrl) return
    if (usesDocumentNavigation && typeof window !== 'undefined') {
      window.location.assign(navigationUrl)
      return
    }
    router.push(navigationUrl as any)
  }, [navigationUrl, onToggle, selectable, usesDocumentNavigation])

  return {
    navigationUrl,
    returnToPath,
    handlePress,
    usesDocumentNavigation,
    isNavigable: Boolean(navigationUrl),
  }
}
