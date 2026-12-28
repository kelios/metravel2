import type { NativeRouteFileHandoff } from './routeFilePolicy'

// Both web callers use browser downloads. Keep cache and sharing SDKs off that graph.
export const shareRouteFile: NativeRouteFileHandoff = async () => false
