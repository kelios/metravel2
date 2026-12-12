import { lazy } from 'react'

export const EmailSubscriptionForm = lazy(() => import('@/components/common/EmailSubscriptionForm'))
export const HomeAdventPromoSection = lazy(() => import('./HomeAdventPromoSection'))
export const HomeAppPromoSection = lazy(() => import('./HomeAppPromoSection'))
export const HomeFAQSection = lazy(() => import('./HomeFAQSection'))
export const HomeInspirationSections = lazy(() => import('./HomeInspirationSections'))
export const HomeWeekendRoutesSection = lazy(() => import('./HomeWeekendRoutesSection'))
// #3847: both rails come from one async chunk (homeRouteRailSections.ts).
const loadRouteRails = () => Promise.resolve(import('./homeRouteRailSections'))
export const HomePopularRoutesSection = lazy(() =>
  loadRouteRails().then((m) => ({ default: m.HomePopularRoutesSection })))
export const HomeNewRoutesSection = lazy(() =>
  loadRouteRails().then((m) => ({ default: m.HomeNewRoutesSection })))
export const HomeQuestsPromoSection = lazy(() => import('./HomeQuestsPromoSection'))
export const HomeBottomCtaSection = lazy(() => import('./HomeBottomCtaSection'))
