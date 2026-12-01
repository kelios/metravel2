/**
 * 1200×630 crop of the approved advent facade art for the /advent share card.
 *
 * Kept out of utils/seo.ts and constants/advent on purpose: both ship in the
 * home page's eager bundle, which sits at its byte ceiling, while this module
 * is imported only by the /advent screen. utils/seoRoutes/staticRoutes.js holds
 * the static-head copy; __tests__/utils/seoRoutes/staticRoutes.test.ts keeps
 * them equal.
 */
export const ADVENT_OG_IMAGE_PATH = '/og/advent.jpg'
