import { DESIGN_TOKENS } from '@/constants/designSystem'

// Shared upper desktop row geometry; no route-specific or network guess.
export const RELATED_NAV_IMAGE_SIDE = 68
export const RELATED_NAV_CARD_BORDER = 1
export const RELATED_NAV_CARD_PADDING = DESIGN_TOKENS.spacing.md
export const RELATED_NAV_ROW_MARGIN_TOP = DESIGN_TOKENS.spacing.xxs
export const RELATED_NAV_ROW_MARGIN_BOTTOM = DESIGN_TOKENS.spacing.lg
export const RELATED_NAV_SECTION_MARGIN_BOTTOM = DESIGN_TOKENS.spacing.xl

/** One desktop row: the thumbnail is taller than its one-label/two-title-line text. */
export const RELATED_NAV_DESKTOP_RESERVE_HEIGHT =
  RELATED_NAV_IMAGE_SIDE + 2 * (RELATED_NAV_CARD_BORDER + RELATED_NAV_CARD_PADDING) +
  RELATED_NAV_ROW_MARGIN_TOP + RELATED_NAV_ROW_MARGIN_BOTTOM + RELATED_NAV_SECTION_MARGIN_BOTTOM
