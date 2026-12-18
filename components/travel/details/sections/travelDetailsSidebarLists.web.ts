import { withLazy } from '../TravelDetailsLazy'

// Web-only async boundary (#2360 / class #1499): a sync import of these lists
// kept them inside TravelDetailsSidebarSection even when wrapped in withLazy.
// `Promise.resolve` normalizes Metro's async-require thenable, as in the
// sibling withLazy boundaries of TravelDetailsDeferred.
const loadNearTravelList = () => Promise.resolve(import('@/components/travel/NearTravelList'))

export const NearTravelListComponent = withLazy(() =>
  loadNearTravelList().then((module) => ({
    default: module.default,
  })),
)

export const PopularTravelListComponent = withLazy(() =>
  Promise.resolve(import('@/components/travel/PopularTravelList')).then((module) => ({
    default: module.default,
  })),
)

// #4309: стрелки по похожим маршрутам рисуются только из непустого ответа
// «Рядом», поэтому их код едет в чанке «Рядом» — к моменту показа он уже
// загружен, отдельного запроса нет. В чанке сайдбара остаётся каркас секций.
export const NavigationArrowsComponent = withLazy(() =>
  loadNearTravelList().then((module) => ({
    default: module.RelatedNavigationArrows,
  })),
)
