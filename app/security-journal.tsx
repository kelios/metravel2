import { useMemo } from 'react';
import { View, Text, Pressable, Platform, ScrollView } from 'react-native';
import Feather from '@expo/vector-icons/Feather';
import { goBackOrReplace } from '@/utils/backNavigation';
import { useRouter, useIsFocused } from 'expo-router';

import { useAuth } from '@/context/AuthContext';
import { buildLoginHref } from '@/utils/authNavigation';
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
import SecurityJournalList from '@/components/settings/SecurityJournalList';
import { translate as i18nT } from '@/i18n'
import { routeMetadata } from '@/utils/seoRoutes/routeMetadata'


// #2740: единый источник SEO маршрута — экран и generateMetadata()
const SECURITY_JOURNAL_SEO = {
    titleKey: 'profile:app.security_journal.zhurnal_bezopasnosti_metravel_5eeea6db',
    descriptionKey: 'profile:app.security_journal.istoriya_sobytiy_bezopasnosti_vashego_akkaun_3c92b399',
    path: '/security-journal',
} as const;

export default function SecurityJournalScreen() {
    useAndroidBackHandler();
    const router = useRouter();
    const isFocused = useIsFocused();
    const { isAuthenticated, authReady } = useAuth();
    const colors = useThemedColors();
    const dockPadding = useScrollBottomPadding(DESIGN_TOKENS.spacing.xxxl);
    const styles = useMemo(() => createSettingsStyles(colors, dockPadding), [colors, dockPadding]);

    if (authReady && !isAuthenticated) {
        return (
            <StandaloneScreen style={styles.container}>
                <Heading level={1} align="center">{i18nT('profile:app.security_journal.zhurnal_bezopasnosti_2276b85a')}</Heading>
                <EmptyState
                    density="full"
                    icon="shield"
                    title={i18nT('profile:app.security_journal.voydite_v_akkaunt_711b2a4a')}
                    description={i18nT('profile:app.security_journal.voydite_chtoby_posmotret_zhurnal_bezopasnost_64d43a76')}
                    action={{
                        label: i18nT('profile:app.security_journal.voyti_b31df6e4'),
                        onPress: () =>
                            router.push(buildLoginHref({ redirect: '/security-journal', intent: 'settings' }) as any),
                    }}
                />
            </StandaloneScreen>
        );
    }

    return (
        <StandaloneScreen style={styles.container}>
            {isFocused && (
                <InstantSEO
                    headKey="security-journal"
                    title={i18nT(SECURITY_JOURNAL_SEO.titleKey)}
                    description={i18nT(SECURITY_JOURNAL_SEO.descriptionKey)}
                    canonical={buildCanonicalUrl(SECURITY_JOURNAL_SEO.path)}
                    robots="noindex, nofollow"
                />
            )}
            <ScrollView style={webTouchScrollStyle} contentContainerStyle={styles.scrollContent}>
                <View style={styles.pageContainer}>
                    <View style={styles.header}>
                        <View style={styles.headerRow}>
                            <View style={styles.headerTitleBlock}>
                                <Heading level={1} style={styles.title}>{i18nT('profile:app.security_journal.zhurnal_bezopasnosti_2276b85a')}</Heading>
                                <Text style={styles.subtitle}>{i18nT('profile:app.security_journal.sobytiya_vashego_akkaunta_3b4dcd0b')}</Text>
                            </View>
                            <Pressable
                                style={[styles.backToProfileButton, globalFocusStyles.focusable]}
                                onPress={() => goBackOrReplace(router, '/profile')}
                                accessibilityRole="button"
                                accessibilityLabel={i18nT('profile:app.security_journal.nazad_2e1d6be6')}
                                {...Platform.select({ web: { cursor: 'pointer' } })}
                            >
                                <Feather name="arrow-left" size={16} color={colors.primaryDark} />
                                <Text style={styles.backToProfileButtonText}>{i18nT('profile:app.security_journal.nazad_2e1d6be6')}</Text>
                            </Pressable>
                        </View>
                    </View>

                    <View style={styles.section}>
                        <SecurityJournalList />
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
    title: i18nT(SECURITY_JOURNAL_SEO.titleKey),
    description: i18nT(SECURITY_JOURNAL_SEO.descriptionKey),
    canonical: SECURITY_JOURNAL_SEO.path,
    robots: 'noindex, nofollow',
  })
}
