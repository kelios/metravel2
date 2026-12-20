import { Platform, StyleSheet, type ViewStyle } from 'react-native';
import type { ThemedColors } from '@/hooks/useTheme';
import { DESIGN_TOKENS } from '@/constants/designSystem';

// React Native Web supports these CSS values, but React Native's shared
// ViewStyle type intentionally does not model them.
const webFixedPosition = { position: 'fixed' } as unknown as ViewStyle;
const webPointerCursor = { cursor: 'pointer' } as unknown as ViewStyle;

/** Тач-таргет кнопок тулбара на любой ширине (#1274). */
const MAP_TOOLBAR_TOUCH_TARGET = 44;
/** Видимая кнопка тулбара на desktop: рамка-таргет остаётся 44. */
const MAP_TOOLBAR_DESKTOP_BUTTON = 32;

/**
 * Вертикальные поля тулбара. На desktop рамки-таргеты 44 сами дают воздух
 * вокруг видимых кнопок 32, поэтому полей нет — тулбар 44 вместо 60.
 * Верхнее поле складывается с safe-area в `QuestFullMap.tsx`.
 */
export const questMapToolbarPaddingY = (isMobile: boolean) => (isMobile ? DESIGN_TOKENS.spacing.xs : 0);

/**
 * Попап точки на web-карте квеста. Leaflet рисует контролы (zoom, z-index 800)
 * над попапами (700), а `autoPan` по умолчанию держит лишь 5px от края — попап у
 * левого края оказывался под кнопками «+/−». Левое поле = отступ контрола 10 +
 * его ширина 48 (замер на проде) + 10 воздуха.
 */
export const QUEST_MAP_POPUP_OPTIONS = {
    autoPan: true,
    autoPanPaddingTopLeft: [68, 12] as [number, number],
    autoPanPaddingBottomRight: [12, 12] as [number, number],
} as const;

export const createQuestFullMapStyles = (colors: ThemedColors, isMobile: boolean) => StyleSheet.create({
    wrap: {
        width: '100%',
        borderRadius: 16,
        overflow: 'hidden',
        borderWidth: 1,
        borderColor: colors.border,
        backgroundColor: colors.surface,
    },
    toolbar: {
        paddingHorizontal: DESIGN_TOKENS.spacing.sm,
        paddingVertical: questMapToolbarPaddingY(isMobile),
        borderBottomWidth: 1,
        borderBottomColor: colors.border,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        backgroundColor: colors.backgroundSecondary,
        minHeight: MAP_TOOLBAR_TOUCH_TARGET,
    },
    toolbarTitle: {
        fontWeight: '700',
        color: colors.text,
        fontSize: 14,
        flex: 1,
        marginRight: 8,
    },
    webButtons: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
    },
    // На desktop между видимыми кнопками уже лежат прозрачные поля рамок.
    toolbarActions: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: isMobile ? DESIGN_TOKENS.spacing.xs : 0,
    },
    routeStatus: {
        minHeight: isMobile ? 36 : 32,
        paddingHorizontal: DESIGN_TOKENS.spacing.sm,
        paddingVertical: isMobile ? DESIGN_TOKENS.spacing.xs : DESIGN_TOKENS.spacing.xxs,
        borderBottomWidth: 1,
        borderBottomColor: colors.border,
        backgroundColor: colors.surface,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
    },
    routeStatusText: {
        flex: 1,
        color: colors.text,
        fontSize: 13,
        fontWeight: '600',
    },
    btn: {
        paddingHorizontal: 12,
        paddingVertical: 8,
        borderRadius: 8,
        backgroundColor: colors.primary,
    },
    btnTxt: {
        color: colors.textOnPrimary,
        fontWeight: '600',
        fontSize: 12,
    },
    // Размер задавал только padding вокруг иконки 18 — на mobile web выходило
    // 34×36dp. Тач-таргет объявляем явно (#1274): прозрачная рамка 44, видимая
    // кнопка — `mobileMenuButtonSurface` (на телефоне заполняет рамку).
    mobileMenuButton: {
        minWidth: MAP_TOOLBAR_TOUCH_TARGET,
        minHeight: MAP_TOOLBAR_TOUCH_TARGET,
        borderRadius: 8,
        alignItems: 'center',
        justifyContent: 'center',
    },
    mobileMenuButtonSurface: {
        width: isMobile ? MAP_TOOLBAR_TOUCH_TARGET : MAP_TOOLBAR_DESKTOP_BUTTON,
        height: isMobile ? MAP_TOOLBAR_TOUCH_TARGET : MAP_TOOLBAR_DESKTOP_BUTTON,
        borderRadius: 8,
        backgroundColor: colors.primary,
        alignItems: 'center',
        justifyContent: 'center',
    },
    fullscreenOverlay: {
        ...(Platform.OS === 'web' ? webFixedPosition : { position: 'absolute' }),
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        zIndex: 1000,
        backgroundColor: colors.background,
    },
    fullscreenClose: {
        width: 44,
        height: 44,
        borderRadius: 22,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: colors.backgroundSecondary,
    },
    // Карта забирает остаток высоты под тулбаром и строкой статуса. Прежний
    // `minHeight: 420` был больше этого остатка (460 − 77 на desktop, 360 − 77 на
    // телефоне): обёртка с `overflow: hidden` обрезала низ карты, `fitBounds`
    // ставил точки в невидимую часть, а фокус маркера прокручивал обёртку —
    // шапка «Карта квеста» уезжала, первый клик по маркеру терялся.
    mapBox: {
        flex: 1,
        minHeight: 0,
    },
    map: {
        width: '100%',
        height: '100%',
    },
    loadingText: {
        textAlign: 'center',
        padding: 20,
        color: colors.textMuted,
    },
    modalOverlay: {
        flex: 1,
        backgroundColor: colors.overlay,
        justifyContent: 'flex-end',
    },
    // Above both the sticky header and the mobile dock (11000).
    webExportOverlay: { ...webFixedPosition, top: 0, right: 0, bottom: 0, left: 0, zIndex: 12000 },
    modalContent: {
        backgroundColor: colors.surface,
        borderTopLeftRadius: 20,
        borderTopRightRadius: 20,
        padding: 20,
        paddingBottom: 30,
    },
    modalTitle: {
        fontSize: 18,
        fontWeight: 'bold',
        textAlign: 'center',
        marginBottom: 20,
        color: colors.text,
    },
    modalOption: {
        padding: 16,
        borderBottomWidth: 1,
        borderBottomColor: colors.border,
    },
    modalOptionText: {
        fontSize: 16,
        color: colors.text,
        textAlign: 'center',
    },
    cancelOption: {
        marginTop: 10,
        backgroundColor: colors.backgroundSecondary,
        borderRadius: 12,
        borderBottomWidth: 0,
    },
    cancelOptionText: {
        fontSize: 16,
        color: colors.textMuted,
        fontWeight: '600',
        textAlign: 'center',
    },
    popupTitle: {
        fontWeight: 'bold',
        fontSize: 14,
        marginBottom: 4,
        color: colors.text,
    },
    popupCoords: {
        fontSize: 12,
        color: colors.textMuted,
    },
    popupNavLabel: {
        marginTop: 10,
        marginBottom: 6,
        fontSize: 12,
        fontWeight: '700',
        color: colors.text,
    },
    popupNavGrid: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        gap: 6,
    },
    popupNavChip: {
        flexGrow: 1,
        flexBasis: '30%',
        minWidth: 86,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        paddingVertical: 6,
        paddingHorizontal: 8,
        borderRadius: 999,
        borderWidth: StyleSheet.hairlineWidth,
        borderColor: colors.borderLight,
        backgroundColor: colors.surface,
        ...(Platform.OS === 'web' ? webPointerCursor : null),
    },
    popupNavIcon: {
        width: 22,
        height: 22,
        borderRadius: 999,
        alignItems: 'center',
        justifyContent: 'center',
    },
    popupNavChipText: {
        flexShrink: 1,
        fontSize: 12,
        fontWeight: '700',
        color: colors.text,
    },
    touchHints: {
        padding: 12,
        backgroundColor: colors.backgroundSecondary,
        borderTopWidth: 1,
        borderTopColor: colors.border,
    },
    hintText: {
        fontSize: 12,
        color: colors.textMuted,
        textAlign: 'center',
    },
});
