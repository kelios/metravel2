// components/trips/planning/tripPlanDeferredSections.tsx
// #1543: единая точка подключения тех секций экрана планировщика, которые на
// первом кадре не рендерятся — вкладки «люди»/«экспорт»/«ещё» и панель
// редактирования владельца. Здесь (native и тесты) они подключены синхронно:
// платформенный сплит нужен только web-бандлу, где каждая такая секция уезжает
// отдельным async-чанком (см. ./tripPlanDeferredSections.web.tsx).
// Канон тот же, что у главной (`components/home/homeDeferredSections*`).
import PhotoUploadWithPreviewDefault from '@/components/travel/PhotoUploadWithPreview'
import TripGamesKitDefault from '@/components/trips/planning/TripGamesKit'
import TripGearChecklistDefault from '@/components/trips/planning/TripGearChecklist'
import TripPlanDescriptionEditorDefault from '@/components/trips/planning/TripPlanDescriptionEditor'
import TripPlanPeoplePanelDefault from '@/components/trips/planning/TripPlanPeoplePanel'
import TripRatingPanelDefault from '@/components/trips/planning/TripRatingPanel'
import TripReportFormDefault from '@/components/trips/planning/TripReportForm'
import TripRouteExportMenuDefault from '@/components/trips/planning/TripRouteExportMenu'

export const PhotoUploadWithPreview = PhotoUploadWithPreviewDefault
export const TripGamesKit = TripGamesKitDefault
export const TripGearChecklist = TripGearChecklistDefault
export const TripPlanDescriptionEditor = TripPlanDescriptionEditorDefault
export const TripPlanPeoplePanel = TripPlanPeoplePanelDefault
export const TripRatingPanel = TripRatingPanelDefault
export const TripReportForm = TripReportFormDefault
export const TripRouteExportMenu = TripRouteExportMenuDefault
