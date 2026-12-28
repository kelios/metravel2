// Single async chunk for the root chrome that mounts on idle on web
// (RootWebDeferredChrome.tsx, `showIdleChrome`). All parts mount at the same moment
// on every page, so one module = one release file and one request (#3847,
// ROUTE-BUNDLE-001), the same rule as rootIdleRuntimeModules.ts.
export { default as WebServiceWorkerCleanup } from '@/components/layout/WebServiceWorkerCleanup'
export { default as NewVersionPrompt } from '@/components/layout/NewVersionPrompt'
export { default as BackToTop } from '@/components/layout/BackToTop'
