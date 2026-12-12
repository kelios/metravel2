// One async chunk for the two route rails that share HomeInspirationSection (#3847,
// ROUTE-BUNDLE-001): «Популярное» and «Новые маршруты» are thin wrappers of ~0.4 KB
// Brotli each, so two `import()` roots cost a release file and a request for nothing.
// The empty site search (#2895) reuses the popular rail and takes the new one along
// as definitions only. The weekend rail stays apart: it carries the origin picker.
export { default as HomePopularRoutesSection } from './HomePopularRoutesSection'
export { default as HomeNewRoutesSection } from './HomeNewRoutesSection'
