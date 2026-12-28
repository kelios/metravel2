// Single async chunk for the deferred widgets of a travel page: the author's
// publication medals in the sidebar, the peer-badge prompt, the frame of the
// «В дорогу» block (#4275), the next-action link and the «share your trip»
// invitation under the article (#4339 moved it out of `[param]`), and the
// route-point access report (#4357), and the save-route CTA at the same article end. All sit below the first screen and render on the
// client only (SSR emits the Suspense fallback), so one file serves them: each
// extra file counts against `all.maxFiles`, and the route chunk `[param]` has
// its own gzip ceiling.
export { default as AuthorPublicationMedals } from '@/components/travel/compactSideBar/parts/AuthorPublicationMedals'
export { default as TravelPeerBadgePrompt } from '@/components/travel/details/sections/TravelPeerBadgePrompt'
export { TravelArticleNextAction } from '@/components/travel/details/sections/TravelArticleNextAction'
export { default as TravelInTripPanel } from '@/components/travel/details/sections/TravelInTripPanel'
export { default as TravelArticleShareTripCta } from '@/components/travel/details/sections/TravelArticleShareTripCta'
export { default as TravelPointAccessReportHost } from '@/components/travel/details/sections/TravelPointAccessReportHost'
export { default as TravelRegisterCtaSection } from '@/components/travel/details/sections/TravelRegisterCtaSection'
