import { Platform, StyleSheet } from 'react-native';
import { type QuestColors, QUEST_DESKTOP_CONTROL_HEIGHT, QUEST_TOUCH_TARGET, SPACING } from './shared';

// Видимая высота контролов ряда: на телефоне поверхность заполняет рамку
// тач-таргета, на desktop она ниже, а рамка остаётся 44 (#1274).
const surfaceHeight = (isMobile: boolean) => (isMobile ? QUEST_TOUCH_TARGET : QUEST_DESKTOP_CONTROL_HEIGHT);

export const createNavControlStyles = (colors: QuestColors, isMobile: boolean, _screenW: number) => ({
    navRow: {
        flexDirection: 'row', alignItems: 'center', gap: SPACING.sm, flexWrap: 'wrap',
    },
    // «Назад»/«Дальше» и круглый переключатель рядом — основная навигация шага,
    // поэтому 44dp по обеим осям (#1274), а не 40/36. Ключи без `Surface` —
    // прозрачные рамки-таргеты, `*Surface` — видимая часть внутри.
    navButton: {
        // Радиус рамки = радиус поверхности: по нему браузер рисует кольцо фокуса.
        minHeight: QUEST_TOUCH_TARGET, justifyContent: 'center', borderRadius: 999,
        ...Platform.select({ web: { cursor: 'pointer', transition: 'opacity 0.15s ease' } as any }),
    },
    // Вертикальные поля поверхностей — запас под крупный системный шрифт:
    // текст не упирается в край, когда перерастает minHeight.
    navButtonSurface: {
        backgroundColor: colors.primary, paddingHorizontal: isMobile ? SPACING.ms : SPACING.md,
        paddingVertical: isMobile ? 10 : SPACING.xs,
        borderRadius: 999, minHeight: surfaceHeight(isMobile), justifyContent: 'center', alignItems: 'center',
    },
    navButtonText: { color: colors.textOnPrimary, fontSize: 13, fontWeight: '700' },
    navToggle: {
        width: QUEST_TOUCH_TARGET, height: QUEST_TOUCH_TARGET, borderRadius: 999,
        justifyContent: 'center', alignItems: 'center',
        ...Platform.select({ web: { cursor: 'pointer' } as any }),
    },
    navToggleSurface: {
        backgroundColor: colors.backgroundSecondary,
        width: surfaceHeight(isMobile), height: surfaceHeight(isMobile), borderRadius: 999,
        justifyContent: 'center', alignItems: 'center',
        borderWidth: 1, borderColor: colors.borderLight,
    },
    navToggleText: { fontSize: 10, color: colors.textMuted },
    coordsButton: {
        // Единственный positive-flex выход ряда (NATIVE-TEXT-ROW-001, #2079):
        // на собственной ширине Android/Yoga мерил «53.2229, 26.6925» одной
        // строкой, а рисовал с переносом — при font_scale 1.15 на Pixel долгота
        // срезалась. minWidth держит чип целым: не влез — уходит на новую строку
        // ряда (flexWrap), а не сжимается до столбика.
        flex: 1,
        minWidth: 128,
        // Высота была целиком от padding + текста (30,5dp на mobile web) —
        // объявленного размера нет, и статический гард такое не видит (#1274).
        minHeight: QUEST_TOUCH_TARGET,
        justifyContent: 'center',
        borderRadius: 8,
        ...Platform.select({ web: { cursor: 'pointer' } as any }),
    },
    coordsButtonSurface: {
        backgroundColor: colors.backgroundSecondary,
        paddingHorizontal: SPACING.sm,
        paddingVertical: isMobile ? SPACING.sm : SPACING.xs,
        minHeight: surfaceHeight(isMobile),
        justifyContent: 'center',
        borderRadius: 8,
        borderWidth: 1,
        borderColor: colors.borderLight,
    },
    coordsButtonText: { color: colors.textMuted, fontSize: 11, fontFamily: Platform.OS === 'web' ? 'monospace' : undefined },
    photoToggle: {
        backgroundColor: colors.primarySoft, paddingHorizontal: 12, paddingVertical: 8,
        borderRadius: 999,
        ...Platform.select({ web: { cursor: 'pointer' } as any }),
    },
    photoToggleText: { color: colors.primaryDark, fontSize: 12, fontWeight: '600' },
    navDropdown: {
        marginTop: 8, backgroundColor: colors.surface, borderRadius: 12,
        borderWidth: 1, borderColor: colors.borderLight, overflow: 'hidden',
        ...Platform.select({ web: { boxShadow: colors.boxShadows.medium } as any }),
    },
    navOption: {
        paddingHorizontal: 16, paddingVertical: 12,
        borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.borderLight,
        ...Platform.select({ web: { cursor: 'pointer' } as any }),
    },
    navOptionText: { color: colors.text, fontSize: 14 },

    photoHint: { fontSize: 12, color: colors.textMuted, marginBottom: SPACING.xs },
} as const);
