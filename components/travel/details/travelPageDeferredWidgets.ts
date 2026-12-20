// Single async chunk for the deferred widgets of a travel page: the author's
// publication medals in the sidebar, the peer-badge prompt, the frame of the
// «В дорогу» block (#4275) and the next-action link under the article. All sit below the first screen and render on the
// client only (SSR emits the Suspense fallback), so one file serves them: each
// extra file counts against `all.maxFiles`, and the route chunk `[param]` has
// its own gzip ceiling.
export { default as AuthorPublicationMedals } from '@/components/travel/compactSideBar/parts/AuthorPublicationMedals'
export { default as TravelPeerBadgePrompt } from '@/components/travel/details/sections/TravelPeerBadgePrompt'
export { TravelArticleNextAction } from '@/components/travel/details/sections/TravelArticleNextAction'
export { default as TravelInTripPanel } from '@/components/travel/details/sections/TravelInTripPanel'
