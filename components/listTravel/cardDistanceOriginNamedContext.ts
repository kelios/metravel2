import { createContext } from 'react'
import type { CardDistanceOrigin } from './travelCardDecisionMeta'

/**
 * #3919: на карточке можно показать только «➤ 120 км», когда точку отсчёта
 * рядом называет «Расстояния от» (ряд управления `/search`). На остальных
 * поверхностях (статья, профиль, /travelsby) выбранный город глобален, но не
 * назван, поэтому подпись остаётся полной: «Краков — 120 км» (#3566).
 */
export const CardDistanceOriginNamedContext = createContext(false)

/** Radius results must display distance from their exact bound city, even during URL hydration. */
export const CatalogRadiusCardOriginContext = createContext<CardDistanceOrigin | null>(null)
