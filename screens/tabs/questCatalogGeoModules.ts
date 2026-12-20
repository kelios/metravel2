// Single async chunk for the quest catalog location flow: the position request
// (QuestsScreen.tsx, on «Nearby» or opening the map) and the message about a refused
// or imprecise position it produces (QuestsContentPanel.tsx). One module = one release
// file and one request (#3847, ROUTE-BUNDLE-001).
export { requestQuestCatalogLocation, describeQuestLocationQuality } from './questCatalogLocation'
export { default as QuestsGeoMessage } from './QuestsGeoMessage'
