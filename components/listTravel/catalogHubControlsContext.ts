import { createContext, type ReactNode } from 'react'

/**
 * Управление выдачей, которое каталог отдаёт шапке хаба `/travelsby`: заголовок,
 * темы и быстрые фильтры стоят одной строкой, но фильтрами владеет каталог.
 * При поиске хаб уходит под результаты без этого контекста, а фильтры остаются
 * сверху в своём ряду (#4110).
 */
export const CatalogHubControlsContext = createContext<{ origin: ReactNode; filters: ReactNode } | null>(null)

/**
 * Раскрытие панели держит экран, а не хаб: когда приходит чанк каталога, хаб из
 * заглушки монтируется заново уже в списке, и открытая панель закрылась бы.
 */
export type BelarusTravelHubProps = { topicsOpen: boolean; onTopicsToggle: () => void }
