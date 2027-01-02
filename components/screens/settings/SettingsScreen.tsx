import { useCallback, useMemo, useRef, useState, type ComponentRef } from 'react';
import { View, Platform, ScrollView, Pressable, Text, type LayoutChangeEvent } from 'react-native';
import Feather from '@expo/vector-icons/Feather';
import { useRouter, type Href } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useAuth } from '@/context/AuthContext';
import { buildLoginHref } from '@/utils/authNavigation';
import { useFavorites } from '@/context/FavoritesContext';
import EmptyState from '@/components/ui/EmptyState';
import KeyboardFormScrollView from '@/components/ui/KeyboardFormScrollView';
import ScreenHeader from '@/components/ui/ScreenHeader';
import { globalFocusStyles } from '@/styles/globalFocus';
import { Heading } from '@/components/ui/Typography';
import { useScreenHeader } from '@/components/layout/ScreenHeaderContext';
import { confirmAction } from '@/utils/confirmAction';
import { deleteCurrentUserAccount } from '@/api/user';
import { ApiError } from '@/api/client';
import { useSettingsProfileForm } from '@/hooks/useSettingsProfileForm';
import { Theme, useTheme, useThemedColors } from '@/hooks/useTheme';
import { showToast } from '@/utils/toast';
import { SkeletonLoader } from '@/components/ui/SkeletonLoader';
import InstantSEO from '@/components/seo/LazyInstantSEO';
import { buildCanonicalUrl } from '@/utils/seo';
import { useIsFocused } from 'expo-router';
import { useUserProfile } from '@/hooks/useUserProfile';
import { useAvatarUpload } from '@/hooks/useAvatarUpload';
import { useBiometricAuth } from '@/hooks/useBiometricAuth';
import { getAppVersionInfo, webTouchScrollStyle } from '@/utils';
import { useScrollBottomPadding } from '@/components/layout/bottomChromeInset';
import { createSettingsStyles } from '@/components/screens/settings/settings.styles';
import { DESIGN_TOKENS } from '@/constants/designSystem';
import { useAndroidBackHandler } from '@/hooks/useAndroidBackHandler';
import StravaSettingsSection from '@/components/settings/StravaSettingsSection';
import DataOwnershipSection from '@/components/settings/DataOwnershipSection';
import ProfileSection from '@/components/settings/ProfileSection';
import ThemeSection, { type ThemeOption } from '@/components/settings/ThemeSection';
import { getSeasonalThemeOptions } from '@/components/layout/seasonalThemeOptions';
import SeasonalThemeStatus from '@/components/layout/SeasonalThemeStatus';
import BiometricSection from '@/components/settings/BiometricSection';
import AccountSection from '@/components/settings/AccountSection';
import DataManagementSection from '@/components/settings/DataManagementSection';
import NavCardSection from '@/components/settings/NavCardSection';
import AppVersionSection from '@/components/settings/AppVersionSection';
import AppTelemetrySection from '@/components/settings/AppTelemetrySection';
import HapticsSettingsSection from '@/components/settings/HapticsSettingsSection';
import LanguageSection from '@/components/settings/LanguageSection';
import OfflineSettingsSection from '@/components/settings/OfflineSettingsSection';
import NotificationSettingsSection from '@/components/settings/NotificationSettingsSection';
import { translate as i18nT } from '@/i18n'
import { useTranslation } from '@/i18n/LocaleProvider';
import { SCREEN_CONTENT_FIRST_PROPS } from '@/utils/screenContentMarker'


// Keep the Strava implementation for a future backend rollout, but hide the settings UI for now.
const STRAVA_SETTINGS_ENABLED = false;

export default function SettingsScreen() {
    const auth = useAuth();
    const ownerId = auth.isAuthenticated && auth.userId ? auth.userId : null;
    // Private form, Telegram and avatar state must be retired on identity change.
    return <ScopedSettingsScreen key={ownerId ?? 'guest'} auth={auth} ownerId={ownerId} />;
}

function ScopedSettingsScreen({ auth, ownerId }: { auth: ReturnType<typeof useAuth>; ownerId: string | null }) {
    // Android: hardware Back возвращает на предыдущий экран (Профиль), а не
    // сбрасывает Tab-навигатор на главную. Хук гейтит по Platform.OS === 'android'.
    useAndroidBackHandler();
    const router = useRouter();
    const isFocused = useIsFocused();
    const { authReady, logout, username } = auth;
    const userId = ownerId;
    const isAuthenticated = ownerId !== null;
    const isWeb = Platform.OS === 'web';
    const header = useScreenHeader({ title: i18nT('profile:app.tabs.settings.nastroyki_bc351c51') });
    const favoritesContext = useFavorites();
    const { theme, setTheme, seasonalTheme, setSeasonalTheme } = useTheme();
    const { t: translateTheme } = useTranslation();
    const colors = useThemedColors();
    const dockPadding = useScrollBottomPadding(DESIGN_TOKENS.spacing.xxxl);
    const styles = useMemo(() => createSettingsStyles(colors, dockPadding), [colors, dockPadding]);
    const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
    const offsets = useRef<Partial<Record<'page' | 'section' | 'language' | 'theme' | 'privacy' | 'data', number>>>({});
    const sections = [
        ['language', i18nT('common:language.settingTitle')],
        ['theme', i18nT('profile:app.tabs.settings.tema_920e1112')],
        ['privacy', i18nT('profile:app.tabs.settings.privatnost_i_dannye_1e79e641')],
        ['data', i18nT('profile:app.tabs.settings.dannye_f2b03773')],
    ] as const;
    type SectionKey = (typeof sections)[number][0];
    const recordOffset = (key: 'page' | 'section' | SectionKey) => (event: LayoutChangeEvent) => {
        offsets.current[key] = event.nativeEvent.layout.y;
    };
    const jumpToSection = (key: SectionKey) => {
        const { page, section, [key]: target } = offsets.current;
        if (page === undefined || section === undefined || target === undefined) return;
        scrollRef.current?.scrollTo({ y: Math.max(0, page + section + target - 8), animated: false });
        if (isWeb && isFocused && typeof document !== 'undefined') {
            document.getElementById(`settings-section-${key}`)?.focus({ preventScroll: true });
        }
    };
    const sectionHeading = (key: SectionKey, label: string) => (
        <View onLayout={recordOffset(key)} testID={`settings-anchor-${key}`}
            nativeID={isFocused ? `settings-section-${key}` : undefined}
            {...(isWeb ? { tabIndex: -1 as const } : null)}>
            <Heading level={2} style={styles.sectionTitle}>{label}</Heading>
        </View>
    );

    const appVersionInfo = useMemo(() => getAppVersionInfo(), []);
    const {
        clearHistory = async () => {},
        clearFavorites = async () => {},
    } = favoritesContext ?? {};

    const { profile: fetchedProfile, setProfile, isLoading: profileLoading, loadProfile, fullName: _fullName } = useUserProfile();
    const profile = userId && fetchedProfile && String(fetchedProfile.user) === userId ? fetchedProfile : null;
    const {
        avatarFile,
        avatarPreviewUrl,
        setAvatarPreviewUrl,
        isUploading: avatarSaving,
        pickAvatar,
        uploadAvatar,
        handleWebFileSelected,
        webFileInputRef,
    } = useAvatarUpload({ onSuccess: (updated) => setProfile(updated, ['avatar']) });

    // AND-17: Biometric auth toggle (native only)
    const biometric = useBiometricAuth();
    const showBiometricToggle = !isWeb && biometric.isAvailable && biometric.isEnrolled && isAuthenticated;

    const [settingsAvatarError, setSettingsAvatarError] = useState(false);

    const {
        firstName,
        setFirstName,
        lastName,
        setLastName,
        youtube,
        setYoutube,
        instagram,
        setInstagram,
        twitter,
        setTwitter,
        vk,
        setVk,
        emailNotifyComments,
        emailNotifyMessages,
        profileSaving,
        derivedDisplayName,
        hasUnsavedChanges,
        saveProfile: handleSaveProfile,
        handleEmailNotifyCommentsChange,
        handleEmailNotifyMessagesChange,
        telegramUsername,
        setTelegramUsername,
        telegramVerified,
        preferredMessenger,
        telegramUsernameDirty,
        telegramBusy,
        telegramAwaitingConfirm,
        saveTelegramUsername,
        startTelegramAuth,
        confirmTelegramAuth,
        changePreferredMessenger,
    } = useSettingsProfileForm({
        userId,
        username,
        profile,
        setProfile,
        setAvatarPreviewUrl,
    });

    const themeOptions = useMemo<ThemeOption<Theme>[]>(
        () => [
            {
                value: 'light',
                label: i18nT('profile:app.tabs.settings.svetlaya_5011d52d'),
                description: i18nT('profile:app.tabs.settings.po_umolchaniyu_70591a06'),
                renderIcon: (size, color) => <Feather name="sun" size={size} color={color} />,
            },
            {
                value: 'dark',
                label: i18nT('profile:app.tabs.settings.temnaya_f8f50e31'),
                description: i18nT('profile:app.tabs.settings.komfortno_v_temnote_cdb57379'),
                renderIcon: (size, color) => <Feather name="moon" size={size} color={color} />,
            },
            {
                value: 'auto',
                label: i18nT('profile:app.tabs.settings.sistemnaya_c4a54d45'),
                description: i18nT('profile:app.tabs.settings.sledovat_nastroykam_ustroystva_3f8a9b61'),
                renderIcon: (size, color) => <Feather name="smartphone" size={size} color={color} />,
            },
        ],
        []
    );

    const seasonalThemeOptions = getSeasonalThemeOptions();

    const messengerOptions = useMemo(
        () => [
            { value: 'telegram' as const, label: i18nT('profile:app.tabs.settings.telegram_d271f81b') },
            { value: 'whatsapp' as const, label: i18nT('profile:app.tabs.settings.whatsapp_b09b7709') },
            { value: 'other' as const, label: i18nT('profile:app.tabs.settings.drugoy_8bd505f6') },
        ],
        []
    );

    const handleDeleteAccount = useCallback(async () => {
        try {
            const confirmed = await confirmAction({
                title: i18nT('profile:app.tabs.settings.udalit_akkaunt_bb9a5af4'),
                message: i18nT('profile:app.tabs.settings.akkaunt_i_vashi_puteshestviya_budut_udaleny__4fb3eb8e'),
                confirmText: i18nT('common:action.delete'),
                cancelText: i18nT('common:action.cancel'),
            });
            if (!confirmed) return;

            await deleteCurrentUserAccount();
            await logout({ serverAlreadyRevoked: true });
            showToast({ type: 'success', text1: i18nT('profile:app.tabs.settings.akkaunt_udalen_faef461b'), visibilityTime: 3000 });
            router.replace('/login');
        } catch (error) {
            const message = error instanceof ApiError ? error.message : i18nT('profile:app.tabs.settings.ne_udalos_udalit_akkaunt_18ea0cfd');
            showToast({ type: 'error', text1: i18nT('profile:app.tabs.settings.oshibka_54cdc7a4'), text2: message, visibilityTime: 4000 });
        }
    }, [logout, router]);

    const handleLogout = useCallback(async () => {
        try {
            const confirmed = await confirmAction({
                title: i18nT('profile:app.tabs.settings.vyhod_iz_akkaunta_001b3d7a'),
                message: i18nT('profile:app.tabs.settings.vyyti_iz_akkaunta_6cb6575a'),
                confirmText: i18nT('profile:app.tabs.settings.vyyti_63a0b3ce'),
                cancelText: i18nT('common:action.cancel'),
            });
            if (!confirmed) return;

            if (await logout()) router.replace('/login');
        } catch (error) {
            console.error('Error logging out:', error);
        }
    }, [logout, router]);

    const handleClearHistory = useCallback(async () => {
        try {
            if (typeof clearHistory !== 'function') return;

            const confirmed = await confirmAction({
                title: i18nT('profile:app.tabs.settings.ochistit_istoriyu_6ea9b985'),
                message: i18nT('profile:app.tabs.settings.ochistit_istoriyu_prosmotrov_c3bd1dea'),
                confirmText: i18nT('profile:app.tabs.settings.ochistit_7b65714a'),
                cancelText: i18nT('common:action.cancel'),
            });
            if (!confirmed) return;

            await clearHistory();
            showToast({ type: 'success', text1: i18nT('profile:app.tabs.settings.istoriya_ochischena_c41440c0'), visibilityTime: 2000 });
        } catch (error) {
            console.error('Error clearing history:', error);
            showToast({ type: 'error', text1: i18nT('profile:app.tabs.settings.oshibka_54cdc7a4'), text2: i18nT('profile:app.tabs.settings.ne_udalos_ochistit_istoriyu_213a57c4'), visibilityTime: 3000 });
        }
    }, [clearHistory]);

    const handleClearFavorites = useCallback(async () => {
        try {
            if (typeof clearFavorites !== 'function') return;

            const confirmed = await confirmAction({
                title: i18nT('profile:app.tabs.settings.ochistit_hochu_poehat_dbb86f70'),
                message: i18nT('profile:app.tabs.settings.ochistit_hochu_poehat_92eed92a'),
                confirmText: i18nT('profile:app.tabs.settings.ochistit_7b65714a'),
                cancelText: i18nT('common:action.cancel'),
            });
            if (!confirmed) return;

            await clearFavorites();
            showToast({ type: 'success', text1: i18nT('profile:app.tabs.settings.hochu_poehat_ochischen_24932af0'), visibilityTime: 2000 });
        } catch (error) {
            console.error('Error clearing favorites:', error);
            showToast({ type: 'error', text1: i18nT('profile:app.tabs.settings.oshibka_54cdc7a4'), text2: i18nT('profile:app.tabs.settings.ne_udalos_ochistit_hochu_poehat_d7481335'), visibilityTime: 3000 });
        }
    }, [clearFavorites]);

    if (!authReady) {
        return (
            <SafeAreaView style={styles.container} edges={['left', 'right', 'bottom']}>
                <ScrollView style={webTouchScrollStyle} contentContainerStyle={styles.scrollContent}>
                    <View style={styles.pageContainer}>
                        <View style={styles.header}>
                            <View style={styles.headerRow}>
                                <View style={styles.headerTitleBlock}>
                                    <SkeletonLoader width={140} height={22} borderRadius={4} />
                                    <SkeletonLoader width={180} height={14} borderRadius={4} style={{ marginTop: 6 }} />
                                </View>
                                <SkeletonLoader width={110} height={40} borderRadius={10} />
                            </View>
                        </View>
                        <View style={{ gap: 14 }}>
                            <SkeletonLoader width="100%" height={180} borderRadius={12} />
                            <SkeletonLoader width="100%" height={120} borderRadius={12} />
                            <SkeletonLoader width="100%" height={100} borderRadius={12} />
                        </View>
                    </View>
                </ScrollView>
            </SafeAreaView>
        );
    }

    if (!isAuthenticated) {
        const signInPrompt = (
            <EmptyState
                density="full"
                icon="settings"
                title={i18nT('profile:app.tabs.settings.voydite_v_akkaunt_d3790281')}
                description={i18nT('profile:app.tabs.settings.voydite_chtoby_upravlyat_nastroykami_i_danny_d8ac08ea')}
                action={{
                    label: i18nT('profile:app.tabs.settings.voyti_41ef2155'),
                    onPress: () => router.push(buildLoginHref({ redirect: '/settings', intent: 'settings' }) as any),
                }}
            />
        );

        if (isWeb) {
            return (
                <SafeAreaView style={styles.container} edges={['left', 'right', 'bottom']}>
                    {signInPrompt}
                </SafeAreaView>
            );
        }

        // #3530 (F-01 QA 1.0.6): согласие на телеметрию принадлежит устройству, а не
        // аккаунту, поэтому гость приложения управляет им здесь (вход — пункт
        // «Настройки» листа «Ещё» и `metravel://settings`). Аккаунтных секций гостю
        // нет. Прокрутка — чтобы при крупном шрифте кнопка входа не уходила под док.
        return (
            <SafeAreaView style={styles.container} edges={['left', 'right', 'bottom']}>
                <ScrollView
                    contentContainerStyle={[styles.scrollContent, styles.guestScrollContent]}
                    testID="settings-guest"
                >
                    <View style={styles.pageContainer}>
                        <View style={styles.section}>
                            <Heading level={2} style={styles.sectionTitle}>{i18nT('profile:app.tabs.settings.privatnost_i_dannye_1e79e641')}</Heading>
                            <AppTelemetrySection styles={styles} colors={colors} />
                            <HapticsSettingsSection styles={styles} colors={colors} />
                        </View>
                    </View>
                    {signInPrompt}
                </ScrollView>
            </SafeAreaView>
        );
    }

    return (
        <SafeAreaView style={styles.container} edges={['left', 'right', 'bottom']}>
            {isFocused && (
                <InstantSEO
                    headKey="settings"
                    title={i18nT('profile:app.tabs.settings.nastroyki_metravel_4f02399c')}
                    description={i18nT('profile:app.tabs.settings.nastroyki_akkaunta_f3ca340a')}
                    canonical={buildCanonicalUrl('/settings')}
                    robots="noindex, nofollow"
                />
            )}
            <KeyboardFormScrollView ref={scrollRef} style={webTouchScrollStyle} contentContainerStyle={styles.scrollContent}>
                <View style={styles.pageContainer} onLayout={recordOffset('page')} testID="settings-anchor-page">
                    {isWeb ? <ScreenHeader header={header} /> : null}

                    <View style={styles.section} onLayout={recordOffset('section')} testID="settings-anchor-section" {...SCREEN_CONTENT_FIRST_PROPS}>
                    <View style={styles.quickLinks} testID="settings-quick-links">
                        {sections.map(([key, label]) => (
                            <Pressable key={key} style={[styles.quickLink, globalFocusStyles.focusable]}
                                onPress={() => jumpToSection(key)} accessibilityRole="button"
                                accessibilityLabel={label} testID={`settings-jump-${key}`}>
                                <Text style={styles.quickLinkText}>{label}</Text>
                            </Pressable>
                        ))}
                    </View>
                    <Heading level={2} style={styles.sectionTitle}>{i18nT('profile:app.tabs.settings.profil_e0a36973')}</Heading>

                    <ProfileSection
                        styles={styles}
                        colors={colors}
                        profile={profile}
                        profileLoading={profileLoading}
                        loadProfile={loadProfile}
                        settingsAvatarError={settingsAvatarError}
                        setSettingsAvatarError={setSettingsAvatarError}
                        derivedDisplayName={derivedDisplayName}
                        firstName={firstName}
                        setFirstName={setFirstName}
                        lastName={lastName}
                        setLastName={setLastName}
                        youtube={youtube}
                        setYoutube={setYoutube}
                        instagram={instagram}
                        setInstagram={setInstagram}
                        twitter={twitter}
                        setTwitter={setTwitter}
                        vk={vk}
                        setVk={setVk}
                        profileSaving={profileSaving}
                        hasUnsavedChanges={hasUnsavedChanges}
                        handleSaveProfile={handleSaveProfile}
                        telegramUsername={telegramUsername}
                        setTelegramUsername={setTelegramUsername}
                        telegramVerified={telegramVerified}
                        telegramBusy={telegramBusy}
                        telegramUsernameDirty={telegramUsernameDirty}
                        telegramAwaitingConfirm={telegramAwaitingConfirm}
                        saveTelegramUsername={saveTelegramUsername}
                        startTelegramAuth={startTelegramAuth}
                        confirmTelegramAuth={confirmTelegramAuth}
                        preferredMessenger={preferredMessenger}
                        changePreferredMessenger={changePreferredMessenger}
                        messengerOptions={messengerOptions}
                        emailNotifyComments={emailNotifyComments}
                        emailNotifyMessages={emailNotifyMessages}
                        handleEmailNotifyCommentsChange={handleEmailNotifyCommentsChange}
                        handleEmailNotifyMessagesChange={handleEmailNotifyMessagesChange}
                        avatarPreviewUrl={avatarPreviewUrl}
                        avatarFile={avatarFile}
                        avatarSaving={avatarSaving}
                        pickAvatar={pickAvatar}
                        uploadAvatar={uploadAvatar}
                        handleWebFileSelected={handleWebFileSelected}
                        webFileInputRef={webFileInputRef}
                    />

                    {sectionHeading('language', i18nT('common:language.settingTitle'))}

                    <LanguageSection styles={styles} colors={colors} />

                    <Heading level={2} style={styles.sectionTitle}>{i18nT('offline:title')}</Heading>

                    <OfflineSettingsSection styles={styles} colors={colors} userId={userId} />

                    <NotificationSettingsSection styles={styles} colors={colors} />
                    {!isWeb && <HapticsSettingsSection styles={styles} colors={colors} />}

                    {sectionHeading('theme', i18nT('profile:app.tabs.settings.tema_920e1112'))}

                    <ThemeSection
                        styles={styles}
                        colors={colors}
                        theme={theme}
                        setTheme={setTheme}
                        themeOptions={themeOptions}
                    />

                    <ThemeSection
                        styles={styles}
                        colors={colors}
                        theme={seasonalTheme}
                        setTheme={setSeasonalTheme}
                        themeOptions={seasonalThemeOptions}
                        title={translateTheme('navigationStatic:seasonalTheme.title')}
                        description={translateTheme('navigationStatic:seasonalTheme.description')}
                        headerIcon="gift"
                        accessibilityLabel={translateTheme('navigationStatic:seasonalTheme.title')}
                        footer={<SeasonalThemeStatus showAdventLink />}
                    />

                    {/* AND-17: Biometric authentication toggle (native only) */}
                    {showBiometricToggle ? (
                        <>
                            <Heading level={2} style={styles.sectionTitle}>{i18nT('profile:app.tabs.settings.bezopasnost_e58cbb03')}</Heading>
                            <BiometricSection styles={styles} colors={colors} biometric={biometric} />
                        </>
                    ) : null}

                    {STRAVA_SETTINGS_ENABLED ? <StravaSettingsSection /> : null}

                    <Heading level={2} style={styles.sectionTitle}>{i18nT('profile:app.tabs.settings.soobscheniya_79276690')}</Heading>

                    <NavCardSection
                        styles={styles}
                        colors={colors}
                        icon="mail"
                        title={i18nT('profile:app.tabs.settings.lichnye_soobscheniya_478df083')}
                        meta={i18nT('profile:app.tabs.settings.perepiska_s_avtorami_puteshestviy_07268df1')}
                        accessibilityLabel={i18nT('profile:app.tabs.settings.pereyti_k_soobscheniyam_86385403')}
                        onPress={() => router.push('/messages' as any)}
                    />

                    {sectionHeading('privacy', i18nT('profile:app.tabs.settings.privatnost_i_dannye_1e79e641'))}

                    {isWeb ? null : <AppTelemetrySection styles={styles} colors={colors} />}

                    <NavCardSection
                        styles={styles}
                        colors={colors}
                        icon="eye"
                        title={i18nT('profile:app.tabs.settings.nastroyki_privatnosti_9f69f2ff')}
                        meta={i18nT('profile:app.tabs.settings.kto_vidit_vashi_puteshestviya_marshruty_i_ko_5154416c')}
                        accessibilityLabel={i18nT('profile:app.tabs.settings.nastroyki_privatnosti_9f69f2ff')}
                        onPress={() => router.push('/privacy-settings' as any)}
                    />

                    <NavCardSection
                        styles={styles}
                        colors={colors}
                        icon="slash"
                        title={i18nT('profile:app.blocked_users.navTitle')}
                        meta={i18nT('profile:app.blocked_users.navMeta')}
                        accessibilityLabel={i18nT('profile:app.blocked_users.navTitle')}
                        onPress={() => router.push('/blocked-users' as Href)}
                    />

                    <DataOwnershipSection />

                    <NavCardSection
                        styles={styles}
                        colors={colors}
                        icon="shield"
                        title={i18nT('profile:app.tabs.settings.zhurnal_bezopasnosti_90168d71')}
                        meta={i18nT('profile:app.tabs.settings.istoriya_vhodov_i_deystviy_s_akkauntom_e7295184')}
                        accessibilityLabel={i18nT('profile:app.tabs.settings.zhurnal_bezopasnosti_90168d71')}
                        onPress={() => router.push('/security-journal' as any)}
                    />

                    <Heading level={2} style={styles.sectionTitle}>{i18nT('profile:app.tabs.settings.akkaunt_72bc7b11')}</Heading>

                    <AccountSection
                        styles={styles}
                        colors={colors}
                        username={username}
                        handleLogout={handleLogout}
                        handleDeleteAccount={handleDeleteAccount}
                    />

                    {sectionHeading('data', i18nT('profile:app.tabs.settings.dannye_f2b03773'))}

                    <DataManagementSection
                        styles={styles}
                        colors={colors}
                        handleClearFavorites={handleClearFavorites}
                        handleClearHistory={handleClearHistory}
                    />

                    <Heading level={2} style={styles.sectionTitle}>{i18nT('profile:app.tabs.settings.prilozhenie_853a0313')}</Heading>

                    <AppVersionSection
                        styles={styles}
                        colors={colors}
                        versionInfo={appVersionInfo}
                    />
                    </View>
                </View>
            </KeyboardFormScrollView>
        </SafeAreaView>
    );
}
