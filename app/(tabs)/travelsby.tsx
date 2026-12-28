import { Suspense, useCallback, useMemo, useState } from 'react';
import { Platform, StyleSheet, View, Text } from 'react-native';
import { usePathname, useRouter } from 'expo-router';
import InstantSEO from '@/components/seo/LazyInstantSEO';
import { useIsFocused } from 'expo-router';
import { useThemedColors } from '@/hooks/useTheme';
import { useResponsiveWidth } from '@/hooks/useResponsive';
import { useAuth } from '@/context/AuthContext';
import { buildCanonicalUrl, buildOgImageUrl, DEFAULT_OG_IMAGE_PATH } from '@/utils/seo';
import FloatingActionButton from '@/components/ui/FloatingActionButton';
import ListTravel from '@/components/listTravel/ListTravelRoute';
import BelarusTravelHub from '@/components/listTravel/BelarusTravelHub';
import CatalogIntroShell from '@/components/listTravel/CatalogIntroShell';
import { trackContentCreateCtaClicked } from '@/utils/growthFunnelAnalytics';
import { translate as i18nT } from '@/i18n'
import { useTranslation } from '@/i18n/LocaleProvider';
import { staticRouteMetadata } from '@/utils/seoRoutes/routeMetadata';


export default function TravelsByScreen() {
    const pathname = usePathname();
    const router = useRouter();
    const isFocused = useIsFocused();
    const colors = useThemedColors();
    const { t } = useTranslation();
    const { isAuthenticated } = useAuth((auth) => ({ isAuthenticated: auth.isAuthenticated }));
    const styles = useMemo(() => createStyles(colors), [colors]);
    const viewportWidth = useResponsiveWidth();
    const isWeb = Platform.OS === 'web';
    const canRenderList = !isWeb || viewportWidth > 0;

    const handleCreateTravelPress = useCallback(() => {
        trackContentCreateCtaClicked({
            contentType: 'route',
            source: 'travelsby_fab',
            authState: 'authenticated',
            intent: 'create-travel',
            action: 'create',
            mode: 'full',
        });
        router.push('/travel/new' as any);
    }, [router]);

    const title = t('seoStatic:root.travelsBy.title');
    const description = t('seoStatic:root.travelsBy.description');
    const [topicsOpen, setTopicsOpen] = useState(false);
    const toggleTopics = useCallback(() => setTopicsOpen((open) => !open), []);
    const catalogIntro = isWeb ? <BelarusTravelHub topicsOpen={topicsOpen} onTopicsToggle={toggleTopics} /> : null;
    const fallback = isWeb ? (
        <CatalogIntroShell>{catalogIntro}</CatalogIntroShell>
    ) : (
        <View style={styles.loading}>
            <Text style={styles.loadingText}>{i18nT('shared:app.tabs.travelsby.zagruzka_6e1743d2')}</Text>
        </View>
    );

    return (
        <>
            {isFocused && (
            <InstantSEO
                headKey="travelsby" // Упрощенный стабильный ключ
                title={title}
                description={description}
                canonical={buildCanonicalUrl(pathname || '/travelsby')}
                image={buildOgImageUrl(DEFAULT_OG_IMAGE_PATH)}
                ogType="website"
            />
            )}
            <View style={styles.container}>
                {canRenderList ? (
                    <Suspense fallback={fallback}>
                        <ListTravel
                            catalogIntro={catalogIntro}
                            enabled={isFocused}
                            initialViewportWidth={isWeb ? viewportWidth : undefined}
                        />
                    </Suspense>
                ) : fallback}

                {isAuthenticated && Platform.OS !== 'web' && (
                    <FloatingActionButton
                        icon="plus"
                        label={i18nT('shared:app.tabs.travelsby.sozdat_marshrut_d02b8145')}
                        onPress={handleCreateTravelPress}
                        testID="fab-create-travel"
                    />
                )}
            </View>
        </>
    );
}

const createStyles = (colors: ReturnType<typeof useThemedColors>) => StyleSheet.create({
    container: {
        flex: 1,
        backgroundColor: colors.background,
    },
    loading: {
        padding: 16,
    },
    loadingText: {
        color: colors.text,
    },
});

// #2740: head статического HTML объявляет маршрут (Expo SDK 58 пишет его из
// generateMetadata, helmet в экспорт больше не попадает); значения — общая таблица
// utils/seoRoutes/staticRoutes.js, та же, что у SSG-генератора.
export function generateMetadata() {
  return staticRouteMetadata('/travelsby');
}
