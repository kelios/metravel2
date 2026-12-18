import { withLazy } from '../TravelDetailsLazy'

// Web-only async boundary (#2360 / class #1499): a sync import of these lists
// kept them inside TravelDetailsSidebarSection even when wrapped in withLazy.
// `Promise.resolve` normalizes Metro's async-require thenable, as in the
// sibling withLazy boundaries of TravelDetailsDeferred.
type NavigationArrowsType = typeof import('@/components/travel/NavigationArrows').default

// #4309: стрелки по похожим маршрутам рисуются только из непустого ответа
// «Рядом», поэтому их код едет в чанке «Рядом», а не в чанке сайдбара. Ссылка
// на компонент запоминается при загрузке чанка и отдаётся синхронно: стрелки
// встают в тот же коммит, что и `relatedTravels`, как до переноса. `React.lazy`
// здесь добавил бы лишний коммит после того, как рамка сайдбара сообщила размер.
let navigationArrows: NavigationArrowsType | null = null

const loadNearTravelList = () =>
  Promise.resolve(import('@/components/travel/NearTravelList')).then((module) => {
    navigationArrows = module.RelatedNavigationArrows
    return module
  })

export const getNavigationArrowsComponent = (): NavigationArrowsType | null => navigationArrows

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
