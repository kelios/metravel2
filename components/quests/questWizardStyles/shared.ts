import type { useThemedColors } from '@/hooks/useTheme';
import { DESIGN_TOKENS } from '@/constants/designSystem';

export type QuestColors = ReturnType<typeof useThemedColors>;

const TOKEN_SPACING = DESIGN_TOKENS.spacing;

/**
 * Шкала отступов мастера — значения `DESIGN_TOKENS.spacing` под локальными
 * именами (локальное `xs` = токен `xxs`, `ms` = токен `sm`): ритм экрана держится
 * на одной шкале, а не на произвольных числах.
 */
export const SPACING = {
    xs: TOKEN_SPACING.xxs,
    sm: TOKEN_SPACING.xs,
    ms: TOKEN_SPACING.sm,
    md: TOKEN_SPACING.md,
    lg: TOKEN_SPACING.lg,
    xl: TOKEN_SPACING.xl,
    xxl: TOKEN_SPACING.xxl,
};

/**
 * Тач-таргет интерактивных элементов мастера на любой ширине (#1274,
 * `guard:touch-targets`). На desktop видимая поверхность контрола ниже —
 * `QUEST_DESKTOP_CONTROL_HEIGHT` внутри прозрачной рамки этого размера.
 */
export const QUEST_TOUCH_TARGET = 44;
export const QUEST_DESKTOP_CONTROL_HEIGHT = 32;
export const QUEST_DESKTOP_STEP_PILL_HEIGHT = 30;

export const QUEST_DESIGN = {
    headerGradient: 'linear-gradient(135deg, var(--color-background) 0%, var(--color-primaryDark) 50%, var(--color-background) 100%)',
    cardGlow: '0 8px 32px rgba(245, 132, 44, 0.08), 0 2px 8px rgba(0,0,0,0.04)',
    cardHoverGlow: '0 16px 48px rgba(245, 132, 44, 0.15), 0 4px 12px rgba(0,0,0,0.08)',
    stepActiveGradient: 'linear-gradient(135deg, var(--color-brand) 0%, var(--color-brandDark) 100%)',
    stepDoneGradient: 'linear-gradient(135deg, var(--color-success) 0%, var(--color-successDark) 100%)',
    titleSize: 28,
    sectionTitleSize: 11,
    bodySize: 15,
};
