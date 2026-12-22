import { useCallback, useMemo } from 'react';
import { View, Text, Pressable, Platform, ScrollView } from 'react-native';
import Feather from '@expo/vector-icons/Feather';
import { useRouter, useIsFocused, useLocalSearchParams } from 'expo-router';

import { useAuth } from '@/context/AuthContext';
import { buildLoginHref } from '@/utils/authNavigation';
import { goBackOrReplace } from '@/utils/backNavigation';
import EmptyState from '@/components/ui/EmptyState';
import { Heading } from '@/components/ui/Typography';
import StandaloneScreen from '@/components/layout/StandaloneScreen';
import { globalFocusStyles } from '@/styles/globalFocus';
import { useThemedColors } from '@/hooks/useTheme';
import { webTouchScrollStyle } from '@/utils';
import { useScrollBottomPadding } from '@/components/layout/bottomChromeInset';
import { createSettingsStyles } from '@/components/screens/settings/settings.styles';
import { DESIGN_TOKENS } from '@/constants/designSystem';
import { useAndroidBackHandler } from '@/hooks/useAndroidBackHandler';
import InstantSEO from '@/components/seo/LazyInstantSEO';
import { buildCanonicalUrl } from '@/utils/seo';
import PrivacySettingsMatrix from '@/components/settings/PrivacySettingsMatrix';
import { translate as i18nT } from '@/i18n'
import { routeMetadata } from '@/utils/seoRoutes/routeMetadata'


// #2740: единый источник SEO маршрута — экран и generateMetadata()
const PRIVACY_SETTINGS_SEO = {
    titleKey: 'profile:app.privacy_settings.nastroyki_privatnosti_metravel_8e4a01fc',
    descriptionKey: 'profile:app.privacy_settings.upravlenie_vidimostyu_vashego_kontenta_2bc82426',
    path: '/privacy-settings',
} as const;

export default function PrivacySettingsScreen() {
    const router = useRouter();
    const params = useLocalSearchParams<{ from?: string }>();
    const isFocused = useIsFocused();
    const { isAuthenticated, authReady } = useAuth();
    const colors = useThemedColors();
    const dockPadding = useScrollBottomPadding(DESIGN_TOKENS.spacing.xxxl);
    const styles = useMemo(() => createSettingsStyles(colors, dockPadding), [colors, dockPadding]);
    const cameFromProfile = params.from === 'profile';

    const handleBackToSource = useCallback(() => {
        if (cameFromProfile) {
            router.replace('/profile' as any);
            return true;
        }

        goBackOrReplace(router, '/profile');
        return true;
    }, [cameFromProfile, router]);

    useAndroidBackHandler(undefined, { resolveBack: handleBackToSource });

    if (authReady && !isAuthenticated) {
        return (
            <StandaloneScreen style={styles.container}>
                <Heading level={1} align="center">{i18nT('profile:app.privacy_settings.privatnost_abbf5093')}</Heading>
                <EmptyState
                    density="full"
                    icon="lock"
                    title={i18nT('profile:app.privacy_settings.voydite_v_akkaunt_df01412b')}
                    description={i18nT('profile:app.privacy_settings.voydite_chtoby_upravlyat_nastroykami_privatn_676e455e')}
                    action={{
                        label: i18nT('profile:app.privacy_settings.voyti_a507295a'),
                        onPress: () =>
                            router.push(buildLoginHref({ redirect: '/privacy-settings', intent: 'settings' }) as any),
                    }}
                />
            </StandaloneScreen>
        );
    }

    return (
        <StandaloneScreen style={styles.container}>
            {isFocused && (
                <InstantSEO
                    headKey="privacy-settings"
                    title={i18nT(PRIVACY_SETTINGS_SEO.titleKey)}
                    description={i18nT(PRIVACY_SETTINGS_SEO.descriptionKey)}
                    canonical={buildCanonicalUrl(PRIVACY_SETTINGS_SEO.path)}
                    robots="noindex, nofollow"
                />
            )}
            <ScrollView style={webTouchScrollStyle} contentContainerStyle={styles.scrollContent}>
                <View style={styles.pageContainer}>
                    <View style={styles.header}>
                        <View style={styles.headerRow}>
                            <View style={styles.headerTitleBlock}>
                                <Heading level={1} style={styles.title}>{i18nT('profile:app.privacy_settings.privatnost_abbf5093')}</Heading>
                                <Text style={styles.subtitle}>{i18nT('profile:app.privacy_settings.kto_vidit_vash_kontent_6ccfac25')}</Text>
                            </View>
                            <Pressable
                                style={[styles.backToProfileButton, globalFocusStyles.focusable]}
                                onPress={handleBackToSource}
                                accessibilityRole="button"
                                accessibilityLabel={i18nT('profile:app.privacy_settings.nazad_577dbd9b')}
                                {...Platform.select({ web: { cursor: 'pointer' } })}
                            >
                                <Feather name="arrow-left" size={16} color={colors.primaryDark} />
                                <Text style={styles.backToProfileButtonText}>{i18nT('profile:app.privacy_settings.nazad_577dbd9b')}</Text>
                            </Pressable>
                        </View>
                    </View>

                    <View style={styles.section}>
                        <PrivacySettingsMatrix />
                    </View>
                </View>
            </ScrollView>
        </StandaloneScreen>
    );
}

// #2740: head статического HTML объявляет маршрут (Expo SDK 58 пишет его из
// generateMetadata, helmet в экспорт больше не попадает); строки те же, что у экрана
export function generateMetadata() {
  return routeMetadata({
    title: i18nT(PRIVACY_SETTINGS_SEO.titleKey),
    description: i18nT(PRIVACY_SETTINGS_SEO.descriptionKey),
    canonical: PRIVACY_SETTINGS_SEO.path,
    robots: 'noindex, nofollow',
  })
}
