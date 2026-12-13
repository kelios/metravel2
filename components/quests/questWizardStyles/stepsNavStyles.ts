import { Platform } from 'react-native';
import {
    type QuestColors,
    QUEST_DESKTOP_STEP_PILL_HEIGHT,
    QUEST_TOUCH_TARGET,
    SPACING,
} from './shared';

export const createStepsNavStyles = (colors: QuestColors, isMobile: boolean, _screenW: number) => ({
    stepsNavigation: {
        flexDirection: 'row',
        // На desktop воздух над и под видимой пилюлей даёт прозрачная рамка
        // тач-таргета (`stepPillTarget`), собственные поля ленты его удвоили бы.
        marginTop: isMobile ? SPACING.xs : 0,
        marginBottom: isMobile ? SPACING.xs : 0,
        // Затухание у краёв рисует EdgeFadeScrollRow и только с той стороны, где
        // есть куда прокручивать: статическая маска гасила первый шаг даже
        // тогда, когда лента помещалась целиком (#1672).
        ...Platform.select({
            web: {
                scrollbarWidth: 'none',
                msOverflowStyle: 'none',
            } as any,
        }),
    },
    stepsGrid: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        marginTop: SPACING.xs,
        gap: SPACING.xs,
        marginBottom: SPACING.xs,
    },

    stepsNavigationContent: {
        gap: SPACING.xs,
        paddingLeft: isMobile ? SPACING.xs : 2,
        paddingRight: SPACING.sm,
    },

    // Тач-таргет пилюли — её собственная прозрачная рамка (#1274): hitSlop ряд
    // срезает. Видимая пилюля внутри: на телефоне заполняет рамку целиком, на
    // desktop ниже — компактная лента без потери цели касания.
    stepPillTarget: {
        minHeight: QUEST_TOUCH_TARGET,
        justifyContent: 'center',
        borderRadius: 999,
        ...Platform.select({ web: { cursor: 'pointer' as const } }),
    },
    // #2146: цвет, контур и значок состояния точки — только из
    // `resolveQuestStepVisualState` (`components/quests/questStepVisualState.ts`),
    // одинаково на web, Android и iPhone. Здесь — геометрия видимой пилюли.
    stepPill: {
        flexDirection: 'row',
        alignItems: 'center',
        borderRadius: 999,
        paddingVertical: SPACING.xs,
        paddingHorizontal: isMobile ? 10 : SPACING.sm,
        maxWidth: 140,
        minHeight: isMobile ? QUEST_TOUCH_TARGET : QUEST_DESKTOP_STEP_PILL_HEIGHT,
        ...Platform.select({
            web: {
                transition: 'all 0.2s ease',
            } as any,
        }),
    },
    // Узкая лента прокручивается, поэтому на desktop подписи даётся место:
    // «Дворец Фештетичей» не обрезается до «Дворец Феш…».
    stepPillNarrow: { maxWidth: isMobile ? 120 : 160, paddingHorizontal: SPACING.sm },
    // Наведение мыши на доступный шаг — состояние `hovered` у Pressable
    // (`QuestStepPill`): ключ-псевдокласс в стиле react-native-web компилирует
    // в битое правило (#2036). Активный шаг держит свой `scale` — он ниже в массиве.
    stepPillHovered: {
        transform: [{ translateY: -1 }],
    },
    stepPillActive: {
        transform: [{ scale: 1.04 }],
    },
    stepPillGlyph: {
        marginRight: SPACING.xs,
        minWidth: 12,
        alignItems: 'center',
    },
    stepPillIndex: {
        fontSize: 11,
        fontWeight: '700',
    },
    stepPillTitle: {
        fontSize: 11,
        fontWeight: '600',
        color: colors.text,
        flexShrink: 1,
        letterSpacing: -0.2,
    },

    navHint: {
        fontSize: 12,
        color: colors.textMuted,
        marginTop: 6,
        letterSpacing: -0.1,
    },
} as const);
