/* global module */
const GAME_SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const GAME_SLUG_MAX_LENGTH = 100;
const GAME_CATEGORY_SLUGS = Object.freeze(['kids', 'couples', 'friends', 'car', 'walk', 'print']);
const GAME_RESERVED_SLUGS = new Set([
  ...GAME_CATEGORY_SLUGS, 'for', 'family', 'couple', 'solo', 'museum', 'home', 'waiting',
]);

/** Same /games route grammar for in-app links, OS ingress and actual game screens. */
function normalizeNativeGamePath(pathname) {
  if (pathname === '/games' || pathname === '/games/') return '/games';
  const slug = /^\/games\/([^/]+)\/?$/.exec(pathname)?.[1];
  if (!slug || slug.length > GAME_SLUG_MAX_LENGTH || !GAME_SLUG_PATTERN.test(slug)) return null;
  if (GAME_RESERVED_SLUGS.has(slug) && !GAME_CATEGORY_SLUGS.includes(slug)) return null;
  return `/games/${slug}`;
}

module.exports = { GAME_SLUG_PATTERN, GAME_SLUG_MAX_LENGTH, GAME_CATEGORY_SLUGS, GAME_RESERVED_SLUGS, normalizeNativeGamePath };
