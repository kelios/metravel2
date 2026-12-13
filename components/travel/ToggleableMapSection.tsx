import React, { useState, useMemo, useEffect, useRef } from 'react';
import { View, StyleSheet, Pressable, Text, ActivityIndicator, Platform, useWindowDimensions } from 'react-native';
import Feather from '@expo/vector-icons/Feather';
import { METRICS } from '@/constants/layout';
import { DESIGN_TOKENS } from '@/constants/designSystem';
import { useThemedColors } from '@/hooks/useTheme';
import { translate as i18nT } from '@/i18n'


type ToggleableMapSectionProps = {
    children: React.ReactNode;
    // TD-04: По умолчанию закрыто — карта монтируется только после первого открытия
    initiallyOpen?: boolean;
    isLoading?: boolean;
    loadingLabel?: string;
    keepMounted?: boolean;
    forceOpenTrigger?: number;
    onOpenChange?: (open: boolean) => void;
};

const ToggleableMapSection = ({
    children,
    initiallyOpen = false,
    isLoading = false,
    loadingLabel = i18nT('travel:components.travel.ToggleableMapSection.zagruzhaem_kartu_16e7cb3f'),
    keepMounted = false,
    forceOpenTrigger,
    onOpenChange,
}: ToggleableMapSectionProps) => {
    const [showMap, setShowMap] = useState(initiallyOpen);
    const [hasOpened, setHasOpened] = useState(initiallyOpen);
    const toggleRef = useRef<React.ElementRef<typeof Pressable>>(null);
    const mapRef = useRef<React.ElementRef<typeof View>>(null);
    const isWeb = Platform.OS === 'web';
    const { width } = useWindowDimensions();
    const isMobile = width < METRICS.breakpoints.tablet;
    const colors = useThemedColors();

    const styles = useMemo(() => createStyles(colors), [colors]);

    const hintText = useMemo(
        () => (showMap && isLoading ? loadingLabel : showMap ? i18nT('travel:components.travel.ToggleableMapSection.skryt_kartu_6b3a3010') : i18nT('travel:components.travel.ToggleableMapSection.pokazat_kartu_3a0d4ed9')),
        [isLoading, loadingLabel, showMap],
    );

    const shouldRenderContainer = showMap || (keepMounted && hasOpened);

    const handleToggle = () => {
        if (isWeb && showMap) {
            const map = mapRef.current as unknown as HTMLElement | null;
            const toggle = toggleRef.current as unknown as HTMLElement | null;
            if (map?.contains(map.ownerDocument.activeElement)) {
                toggle?.focus({ preventScroll: true });
            }
        }
        setShowMap((prev) => {
            const next = !prev;
            if (next && !hasOpened) {
                setHasOpened(true);
            }
            onOpenChange?.(next);
            return next;
        });
    };

    useEffect(() => {
        if (forceOpenTrigger === undefined) return;
        setShowMap(true);
        setHasOpened(true);
        onOpenChange?.(true);
    }, [forceOpenTrigger, onOpenChange]);

    return (
        <View style={styles.wrapper}>
            <Pressable
                ref={toggleRef}
                onPress={handleToggle}
                accessibilityRole="button"
                accessibilityLabel={hintText}
                accessibilityState={{ expanded: showMap }}
                {...(isWeb ? { 'aria-expanded': showMap } : {})}
                style={({ pressed, hovered }) => [
                    styles.toggleButton,
                    hovered && styles.toggleButtonHovered,
                    pressed && styles.toggleButtonPressed,
                ]}
            >
                <Feather name="map-pin" size={18} color={colors.text} />
                <Text style={[styles.toggleText, isMobile && styles.toggleTextMobile]}>
                    {hintText}
                </Text>
                <Feather name={showMap ? 'chevron-up' : 'chevron-down'} size={18} color={colors.text} />
            </Pressable>

            {shouldRenderContainer && (
                <View
                    ref={mapRef}
                    style={[
                        styles.mapContainer,
                        isMobile && styles.mapContainerMobile,
                        !showMap && styles.mapContainerCollapsed,
                    ]}
                >
                    {showMap ? (
                        isLoading ? (
                            <View style={styles.loadingState}>
                                {Platform.OS === 'web' ? (
                                    <View style={styles.loadingSkeleton}>
                                        <Feather name="map" size={24} color={colors.textMuted} />
                                    </View>
                                ) : (
                                    <ActivityIndicator color={colors.primaryDark} accessibilityLabel={i18nT('travel:components.travel.ToggleableMapSection.zagruzka_karty_marshruta_12ef3d0a')} />
                                )}
                            </View>
                        ) : (
                            children
                        )
                    ) : (
                        keepMounted ? children : null
                    )}
                </View>
            )}
        </View>
    );
};

export default React.memo(ToggleableMapSection);

// ✅ УЛУЧШЕНИЕ: Функция создания стилей с динамическими цветами для поддержки тем
const createStyles = (colors: ReturnType<typeof useThemedColors>) => StyleSheet.create({
    wrapper: {
        width: '100%',
    },
    toggleButton: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        paddingVertical: 10,
        minHeight: 44,
        paddingHorizontal: DESIGN_TOKENS.spacing.lg,
        borderRadius: DESIGN_TOKENS.radii.md,
        gap: DESIGN_TOKENS.spacing.sm,
        backgroundColor: colors.surface,
        borderWidth: 1,
        borderColor: colors.borderLight,
        ...Platform.select({
          web: {
            cursor: 'pointer' as any,
            transition: 'background-color 0.2s ease, border-color 0.2s ease' as any,
          },
        }),
    },
    // Наведение мыши — состояние `hovered` у Pressable: ключ-псевдокласс в
    // StyleSheet react-native-web компилирует в битое правило (#2036).
    toggleButtonHovered: {
        backgroundColor: colors.backgroundSecondary,
        borderColor: colors.border,
    },
    toggleButtonPressed: {
        backgroundColor: colors.backgroundSecondary,
    },
    toggleText: {
        fontSize: DESIGN_TOKENS.typography.sizes.md,
        fontWeight: '600',
        color: colors.text,
    },
    toggleTextMobile: {
        fontSize: DESIGN_TOKENS.typography.sizes.sm,
    },
    mapContainer: {
        marginTop: DESIGN_TOKENS.spacing.md,
        width: '100%',
        minHeight: 400,
        borderRadius: DESIGN_TOKENS.radii.md,
        overflow: Platform.OS === 'web' ? 'visible' : 'hidden',
        backgroundColor: colors.surface,
        borderWidth: 1,
        borderColor: colors.borderLight,
    },
    // Keep Leaflet mounted without exposing its controls in the tab order or AX tree.
    mapContainerCollapsed: { display: 'none' },
    mapContainerMobile: {
        minHeight: 300,
        borderRadius: 0,
    },
    loadingState: {
        flex: 1,
        alignItems: 'center',
        justifyContent: 'center',
        gap: DESIGN_TOKENS.spacing.md,
    },
    loadingText: {
        fontSize: DESIGN_TOKENS.typography.sizes.sm,
        color: colors.textMuted,
    },
    loadingSkeleton: {
        width: 52,
        height: 52,
        borderRadius: 14,
        borderWidth: 1,
        backgroundColor: colors.surfaceLight,
        borderColor: colors.border,
        alignItems: 'center',
        justifyContent: 'center',
    },
});
