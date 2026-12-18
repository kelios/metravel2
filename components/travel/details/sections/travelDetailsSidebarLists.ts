import NavigationArrows from '@/components/travel/NavigationArrows'

export { default as NearTravelListComponent } from '@/components/travel/NearTravelList'
export { default as PopularTravelListComponent } from '@/components/travel/PopularTravelList'

// Native: один бандл, компонент есть сразу. Web-вариант отдаёт его после
// загрузки чанка «Рядом» (см. travelDetailsSidebarLists.web).
export const getNavigationArrowsComponent = (): typeof NavigationArrows | null => NavigationArrows
