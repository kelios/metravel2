// Single async chunk for the root chrome that RootWebDeferredChrome.tsx mounts on its
// first render on every page (`showNetworkStatusChrome` and `showRuntimeEffects` start
// true). Both parts always load at the same moment, so one module = one release file and
// one request (#3847, ROUTE-BUNDLE-001), the same rule as rootIdleChromeModules.ts.
export { NetworkStatus } from '@/components/ui/NetworkStatus'
export { default as WebAppRuntimeEffects } from '@/components/layout/WebAppRuntimeEffects'
