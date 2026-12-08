export const SEARCH_CATALOG_PATH = '/search'
// Без ведущих нулей и знака: у страницы ровно один канонический номер.
export const SEARCH_CATALOG_PAGE_PATTERN = /^[1-9]\d{0,5}$/

/** Публичные каталоги, чьи фильтры живут в адресе. */
export const isCatalogUrlSyncPath = (pathname: string | null | undefined): boolean =>
  pathname === SEARCH_CATALOG_PATH || pathname === '/travelsby'
