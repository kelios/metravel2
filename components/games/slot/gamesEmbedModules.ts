// Один ленивый модуль — один файл сборки — для всех встроек игр на чужих поверхностях
// (#4275, #4278, #4281, #4282, #4283, #4291): панель «В дорогу» статьи, блок занятий квеста,
// города квестов и места, «Набор в дорогу» планировщика, секция главной и паспорт профиля.
// Рамки поверхностей (`TravelInTripPanel`, `TravelInTripLine`, `LazyActivitySlot`,
// `tripPlanDeferredSections`, `HomeGamesSlot`, `GamePassportSlot`) грузят встройку только через этот модуль:
// отдельный `import()` каждой поверхности давал по файлу на поверхность и общую группу
// игрового кода между ними (+3 файла и ~2,3 КБ gzip к `all.maxFiles` и `total`). Один
// модуль = один файл и один запрос (#3847, ROUTE-BUNDLE-001,
// `__tests__/scripts/bundle-budget-lazy-groups.test.ts`). Только web: native-пары рамок
// встроек не рисуют и сюда не ходят.
export { default as TravelInTripBody, scrollToInTripPanel } from '@/components/travel/details/sections/TravelInTripBody.web'
export { default as ActivitySlotBody } from './ActivitySlotBody'
export { default as TripGamesKit } from '@/components/trips/planning/TripGamesKit.web'
export { default as HomeGamesSection } from '@/components/home/HomeGamesSection'
export { default as GamePassport } from '../passport/GamePassport'
