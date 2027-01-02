import type { ClearPrivateShares, NativeRouteFileHandoff } from './routeFilePolicy'

// Both web callers use browser downloads. Keep cache and sharing SDKs off that graph.
export const shareRouteFile: NativeRouteFileHandoff = async () => false
export const clearPrivateShares: ClearPrivateShares = async () => {}
