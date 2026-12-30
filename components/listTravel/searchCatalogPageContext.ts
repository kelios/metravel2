import { createContext, useContext, useEffect, type ReactElement } from 'react'

/**
 * #3335: серверная страница каталога `/search?page=N` — номер для canonical
 * и навигация без JavaScript в первом HTML. `null` — указателя нет:
 * статика без SSR, фильтры, переход внутри приложения, другие списки.
 * `dismiss` снимает указатель до конца жизни экрана.
 */
export type SearchCatalogVisiblePage = { page: number; noScriptLinks?: ReactElement; dismiss: () => void }

export const SearchCatalogPageContext = createContext<SearchCatalogVisiblePage | null>(null)

/**
 * Поиск, фильтры и сортировка каталога живут в состоянии списка и пишутся в адрес
 * через `history.replaceState` мимо роутера, поэтому параметры маршрута их не
 * видят. Список сам снимает указатель при первом отходе от чистого каталога.
 */
export function useUntouchedSearchCatalogPage(isCatalogChanged: boolean): number | undefined {
  const catalogPage = useContext(SearchCatalogPageContext)
  useEffect(() => {
    if (isCatalogChanged) catalogPage?.dismiss()
  }, [catalogPage, isCatalogChanged])
  return isCatalogChanged ? undefined : catalogPage?.page
}
