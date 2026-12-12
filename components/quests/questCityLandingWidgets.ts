// Lazy part of the quest city page `/quests/<city>` (#3847, ROUTE-BUNDLE-001): the
// age/length picker above the grid (#3522) and the city notes below it (#1569) share
// one async chunk outside `index:quests-city`. The picker is fetched when the route
// module evaluates; the notes render only on web after the quest bundles settle, so
// they ride in the same file instead of adding one.
export { default as QuestCityPicker } from './QuestCityPicker'
export { default as QuestCityLandingSections } from './QuestCityLandingSections'
