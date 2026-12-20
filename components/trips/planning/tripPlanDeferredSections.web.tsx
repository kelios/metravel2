// components/trips/planning/tripPlanDeferredSections.web.tsx
// #1543: web-половина сплита. Экран планировщика открывается на вкладке
// `route`, поэтому вкладки «люди»/«экспорт»/«ещё» и панель редактирования
// владельца (isOwner && isEditing) на первом кадре не рендерятся, а их деревья
// всё равно ехали eager-чанками маршрута. Каждая секция получает собственную
// async-границу; синхронного двойника в этом файле нет — иначе Metro оставил бы
// ребро в графе и `React.lazy` не сэкономил бы ни байта (класс дефекта #1499).
// `safeLazy`, а не сырой `React.lazy`: он переживает транзиентный отказ
// Metro async-require при гидратации и не оставляет пустую панель.
import { safeLazy } from '@/components/layout/safeLazy'

export const PhotoUploadWithPreview = safeLazy(
  () => import('@/components/travel/PhotoUploadWithPreview'),
  'PhotoUploadWithPreview',
  { retries: 1 },
)
export const TripGearChecklist = safeLazy(
  () => import('@/components/trips/planning/TripGearChecklist'),
  'TripGearChecklist',
  { retries: 1 },
)
// #4282: «Набор в дорогу» с API игр приходит общим модулем встроек игр (`gamesEmbedModules`):
// один файл на все поверхности. На native — заглушка (`TripGamesKit.tsx`).
export const TripGamesKit = safeLazy(
  () => Promise.resolve(import('@/components/games/slot/gamesEmbedModules')).then((m) => ({ default: m.TripGamesKit })),
  'TripGamesKit',
  { retries: 1 },
)
export const TripPlanPeoplePanel = safeLazy(
  () => import('@/components/trips/planning/TripPlanPeoplePanel'),
  'TripPlanPeoplePanel',
  { retries: 1 },
)
export const TripRatingPanel = safeLazy(
  () => import('@/components/trips/planning/TripRatingPanel'),
  'TripRatingPanel',
  { retries: 1 },
)
export const TripPlanDescriptionEditor = safeLazy(
  () => import('@/components/trips/planning/TripPlanDescriptionEditor'),
  'TripPlanDescriptionEditor',
  { retries: 1 },
)
export const TripReportForm = safeLazy(
  () => import('@/components/trips/planning/TripReportForm'),
  'TripReportForm',
  { retries: 1 },
)
export const TripRouteExportMenu = safeLazy(
  () => import('@/components/trips/planning/TripRouteExportMenu'),
  'TripRouteExportMenu',
  { retries: 1 },
)
