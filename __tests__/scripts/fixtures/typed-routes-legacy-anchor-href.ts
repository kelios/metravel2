import type { Href } from 'expo-router'

// #5413: a bare in-page anchor is not a typed route. Once
// `.expo/types/router.d.ts` exists, this assignment must be TS2322.
const anchor: string = 'section'
export const legacyAnchorHref: Href = `#${anchor}`
