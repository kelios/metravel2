import { StyleSheet, Platform } from 'react-native';
import { DESIGN_TOKENS } from '@/constants/designSystem';

export const styles = StyleSheet.create({
    pageHeading: { position: 'absolute', width: 1, height: 1, overflow: 'hidden', opacity: 0 },
    mobileContainer: {
        flex: 1,
        minHeight: 0,
    },
    webViewportBounded: {
        flexBasis: 'auto',
        flexGrow: 0,
        flexShrink: 0,
        minHeight: 0,
        overflow: 'hidden',
    },
    hydrationFallback: {
        alignItems: 'center',
        justifyContent: 'center',
    },
    desktopPage: {
        flex: 1,
        ...(Platform.OS === 'web'
            ? { minHeight: '70vh' as any, width: '100%' }
            : {}),
    },
    desktopContainer: {
        flex: 1,
        ...(Platform.OS === 'web'
            ? { maxWidth: 1000, width: '100%', alignSelf: 'center' as any, paddingVertical: DESIGN_TOKENS.spacing.md }
            : {}),
    },
    desktopInner: {
        flex: 1,
        flexDirection: 'row',
        borderWidth: 1,
        borderRadius: DESIGN_TOKENS.radii.lg,
        overflow: 'hidden',
    },
    // 320 px — решение #2267: после #2264 имя собеседника получает в строке 221 px
    // (17 знаков целиком, 22 знака из длинного имени), а контейнер ограничен
    // 1000 px — каждые +10 px панели отнимались бы у чата (680 px).
    sidebar: {
        width: 320,
        borderRightWidth: 1,
    },
    fullPanel: {
        flex: 1,
    },
    chatArea: {
        flex: 1,
    },
    emptyChat: {
        flex: 1,
        alignItems: 'center',
        justifyContent: 'center',
    },
});
