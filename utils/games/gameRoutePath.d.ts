export const GAME_SLUG_PATTERN: RegExp
export const GAME_SLUG_MAX_LENGTH: number
export const GAME_CATEGORY_SLUGS: readonly ['kids', 'couples', 'friends', 'car', 'walk', 'print']
export const GAME_RESERVED_SLUGS: ReadonlySet<string>
export function normalizeNativeGamePath(pathname: string): string | null
