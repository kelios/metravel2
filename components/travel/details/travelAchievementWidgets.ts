// Single async chunk for the achievement widgets of a travel page: the author's
// publication medals in the sidebar and the peer-badge prompt under the article.
// Both mount after hydration and share the achievements API and SVG medals, so
// one file serves both (each extra file counts against `all.maxFiles`).
export { default as AuthorPublicationMedals } from '@/components/travel/compactSideBar/parts/AuthorPublicationMedals'
export { default as TravelPeerBadgePrompt } from '@/components/travel/details/sections/TravelPeerBadgePrompt'
