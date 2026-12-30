// Single async chunk for the quest catalog location flow: the position request
// (useQuestVisitorLocation.ts: «Nearby», the map, the quiet start) and the message about a refused
// or imprecise position it produces (QuestsContentPanel.tsx). One module = one release
// file and one request (#3847, ROUTE-BUNDLE-001).
export { requestQuestCatalogLocation, describeQuestLocationQuality, describeQuestNearbyEmpty } from './questCatalogLocation'
export { default as QuestsGeoMessage } from './QuestsGeoMessage'
