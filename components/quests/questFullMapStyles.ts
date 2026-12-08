import { Platform, StyleSheet, type ViewStyle } from 'react-native';
import type { ThemedColors } from '@/hooks/useTheme';

// React Native Web supports these CSS values, but React Native's shared
// ViewStyle type intentionally does not model them.
const webFixedPosition = { position: 'fixed' } as unknown as ViewStyle;
const webPointerCursor = { cursor: 'pointer' } as unknown as ViewStyle;

export const createQuestFullMapStyles = (colors: ThemedColors) => StyleSheet.create({
    wrap: {
        width: '100%',
        borderRadius: 16,
        overflow: 'hidden',
        borderWidth: 1,
        borderColor: colors.border,
        backgroundColor: colors.surface,
    },
    toolbar: {
        paddingHorizontal: 12,
        paddingVertical: 8,
        borderBottomWidth: 1,
        borderBottomColor: colors.border,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        backgroundColor: colors.backgroundSecondary,
        minHeight: 44,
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
    toolbarActions: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
    },
    routeStatus: {
        minHeight: 36,
        paddingHorizontal: 12,
        paddingVertical: 8,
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
    // 34×36dp. Тач-таргет объявляем явно (#1274).
    mobileMenuButton: {
        padding: 8,
        minWidth: 44,
        minHeight: 44,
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
    mapBox: {
        flex: 1,
        minHeight: 420,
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
