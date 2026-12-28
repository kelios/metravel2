import { memo, useMemo, type ComponentProps } from 'react'
import { Image, Platform, ScrollView, StatusBar, StyleSheet, View, type ViewStyle } from 'react-native'
import { useIsFocused } from 'expo-router'
import Feather from '@expo/vector-icons/Feather'
import InstantSEO from '@/components/seo/LazyInstantSEO'
import CustomHeader from '@/components/layout/CustomHeader'
import { ReplayOnboardingButton } from '@/components/onboarding/OnboardingScreen'
import AppStoreButtons from '@/components/appDownload/AppStoreButtons'
import { Heading, Body, Caption, Eyebrow } from '@/components/ui/Typography'
import LinkPressable from '@/components/ui/LinkPressable'
import { useResponsive } from '@/hooks/useResponsive'
import { APP_DOWNLOAD_LAYOUT, APP_DOWNLOAD_WIDE_MIN_WIDTH } from '@/components/appDownload/appDownloadLayout'
import { breakpointLayoutProps, breakpointStyle } from '@/utils/breakpointLayout'
import { useTheme, useThemedColors, type ThemedColors } from '@/hooks/useTheme'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import { buildCanonicalUrl, buildOgImageUrl, DEFAULT_OG_IMAGE_PATH } from '@/utils/seo'
import { webTouchScrollStyle } from '@/utils'
import { translate as i18nT } from '@/i18n'
import { routeMetadata } from '@/utils/seoRoutes/routeMetadata'
import AppDownloadJsonLd from '@/components/appDownload/AppDownloadJsonLd'
import { webStyle } from '@/utils/webProps'
import { DEFAULT_STICKY_HEADER_HEIGHT } from '@/utils/sectionScrollOffset'

// 320×320 WebP (3,6 КБ) вместо мастера иконки для сторов 1024×1024 PNG (303 КБ):
// здесь она рисуется в 96 px. Мастер остаётся только для сборки приложения (app.json).
const APP_ICON = require('@/assets/images/app-icon.webp')

type FeatherName = ComponentProps<typeof Feather>['name']

const FEATURES: { icon: FeatherName; title: string; text: string }[] = [
  { icon: 'map', get title() { return i18nT('sharedStatic:app.app.karta_mest_ca36ea2c') }, get text() { return i18nT('sharedStatic:app.app.tysyachi_tochek_i_marshrutov_belarusi_i_ne_t_16972faa') } },
  { icon: 'flag', get title() { return i18nT('sharedStatic:app.app.gorodskie_kvesty_bedf74f9') }, get text() { return i18nT('sharedStatic:app.app.prohodite_kvest_marshruty_po_gorodam_pryamo__09504292') } },
  { icon: 'book-open', get title() { return i18nT('sharedStatic:app.app.putevoditeli_f648086c') }, get text() { return i18nT('sharedStatic:app.app.stati_puteshestviya_s_foto_tochkami_na_karte_6ee82ed6') } },
  { icon: 'heart', get title() { return i18nT('sharedStatic:app.app.svoe_izbrannoe_46c5fb28') }, get text() { return i18nT('sharedStatic:app.app.sohranyayte_marshruty_i_mesta_stroyte_sobstv_239eb2e6') } },
]

const STEPS: { title: string; text: string }[] = [
  { get title() { return i18nT('sharedStatic:appDownload.page.step1Title') }, get text() { return i18nT('sharedStatic:appDownload.page.step1Text') } },
  { get title() { return i18nT('sharedStatic:appDownload.page.step2Title') }, get text() { return i18nT('sharedStatic:appDownload.page.step2Text') } },
  { get title() { return i18nT('sharedStatic:app.app.ustanovite_prilozhenie_468f0c89') }, get text() { return i18nT('sharedStatic:app.app.posle_prisoedineniya_poyavitsya_knopka_ustan_0c176249') } },
]

// #2740: единый источник SEO маршрута — экран и generateMetadata()
const APP_DOWNLOAD_SEO = {
  titleKey: 'sharedStatic:appDownload.page.seoTitle',
  descriptionKey: 'sharedStatic:appDownload.page.seoDescription',
  path: '/app',
} as const

function AppDownloadScreen() {
  const colors = useThemedColors()
  const { isDark } = useTheme()
  const { width } = useResponsive()
  const isFocused = useIsFocused()
  const isWide = width >= APP_DOWNLOAD_WIDE_MIN_WIDTH
  const styles = useMemo(() => createStyles(colors), [colors])

  const title = i18nT(APP_DOWNLOAD_SEO.titleKey)
  const description = i18nT(APP_DOWNLOAD_SEO.descriptionKey)
  const canonical = buildCanonicalUrl(APP_DOWNLOAD_SEO.path)

  return (
    <>
      {isFocused && (
        <InstantSEO
          headKey="app"
          title={title}
          description={description}
          canonical={canonical}
          image={buildOgImageUrl(DEFAULT_OG_IMAGE_PATH)}
          ogType="website"
        />
      )}
      <AppDownloadJsonLd description={description} pageUrl={canonical} />
      <CustomHeader />
      <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />
      <ScrollView style={webTouchScrollStyle} contentContainerStyle={styles.scrollContent}>
        {/* #1617: no sr-only duplicate H1 here — the page's single semantic
            <h1> is the visible hero Heading below (level=1, now a real <h1>
            since Typography.tsx passes aria-level). The old hidden node
            reused the SEO `title` (InstantSEO above) verbatim as a second H1. */}

        {/* Hero */}
        <View style={styles.hero}>
          <Image source={APP_ICON} style={styles.appIcon} resizeMode="contain" accessibilityLabel={i18nT('shared:app.app.ikonka_prilozheniya_metravel_e4871974')} />
          <Eyebrow color={colors.primaryText} style={styles.eyebrow}>
            {i18nT('shared:app.app.mobilnoe_prilozhenie_462563b9')}</Eyebrow>
          <Heading level={1} align="center" color={colors.text}>
            {i18nT('shared:app.app.metravel_puteshestviya_v_karmane_7ec352c1')}</Heading>
          <Body align="center" color={colors.textMuted} style={styles.heroSubtitle}>
            {i18nT('sharedStatic:appDownload.page.heroSubtitle')}</Body>

          <View style={styles.ctaWrap}>
            <AppStoreButtons source="app_page" testID="app-page-store-buttons" />
            {Platform.OS === 'web' ? (
              // Блок есть и в статическом HTML (он всегда узкий): на desktop его показывает
              // critical CSS, иначе гидратация сдвигала всё ниже hero.
              <View
                style={[styles.storeQr, breakpointStyle(APP_DOWNLOAD_LAYOUT, 'storeQr', isWide)]}
                {...breakpointLayoutProps(APP_DOWNLOAD_LAYOUT, 'storeQr')}
                testID="app-page-store-qr"
              >
                {(['ios', 'android'] as const).map(platform => (
                  <View key={platform} style={styles.storeQrItem}>
                    {isWide ? (
                      <Image source={{ uri: `/assets/images/app-store-${platform}-qr.svg` }} style={styles.storeQrImage}
                        accessibilityLabel={platform === 'ios' ? i18nT('sharedStatic:appDownload.page.scanIos') : i18nT('sharedStatic:appDownload.page.scanAndroid')}
                        testID={`app-page-store-qr-${platform}`} />
                    ) : (
                      // Телефону QR не нужен и не грузится; место того же размера.
                      <View style={styles.storeQrImage} />
                    )}
                    <Caption color={colors.textMuted} align="center">{platform === 'ios'
                      ? i18nT('sharedStatic:appDownload.appStore.label') : i18nT('sharedStatic:appDownload.googlePlay.label')}</Caption>
                  </View>
                ))}
              </View>
            ) : null}
            <Caption align="center" color={colors.textMuted} style={styles.platformNote}>
              {i18nT('sharedStatic:appDownload.page.platformNote')}</Caption>
          </View>

          <View style={styles.badge}>
            <Feather name="award" size={14} color={colors.primaryText} />
            <Caption color={colors.primaryText}>{i18nT('sharedStatic:appDownload.page.availability')}</Caption>
          </View>
        </View>

        {/* Features */}
        <View style={styles.section}>
          <Heading level={2} align="center" color={colors.text}>
            {i18nT('shared:app.app.chto_vnutri_89e8167a')}</Heading>
          <ReplayOnboardingButton />
          <View style={styles.featureGrid}>
            {FEATURES.map((f) => (
              <View
                key={f.title}
                style={[styles.featureCard, breakpointStyle(APP_DOWNLOAD_LAYOUT, 'featureCard', isWide)]}
                {...breakpointLayoutProps(APP_DOWNLOAD_LAYOUT, 'featureCard')}
              >
                <Feather name={f.icon} size={28} color={colors.primary} style={styles.featureIcon} />
                <Heading level={3} color={colors.text}>
                  {f.title}
                </Heading>
                <Body color={colors.textMuted} style={styles.featureText}>
                  {f.text}
                </Body>
              </View>
            ))}
          </View>
        </View>

        <View nativeID="offline" style={[styles.section, styles.offlineSection]}>
          <Heading level={2} align="center" color={colors.text}>
            {i18nT('sharedStatic:appDownload.page.offlineHeading')}
          </Heading>
          <Body color={colors.textMuted}>
            {i18nT('sharedStatic:appDownload.page.offlineNativePath', {
              profile: i18nT('navigationStatic:breadcrumb.profile'),
              settings: i18nT('profile:components.screens.profile.ProfileSectionsHub.items.settings.title'),
              library: i18nT('offline:settingsTitle'),
            })}
          </Body>
          <Body color={colors.textMuted}>
            {i18nT('sharedStatic:appDownload.page.offlineInstructions', {
              save: i18nT('offline:saveOffline'),
              download: i18nT('quests:components.quests.questWizardShell.skachat_oflayn_b6488863'),
              library: i18nT('offline:settingsTitle'),
            })}
          </Body>
          <Body color={colors.textMuted}>
            {i18nT('sharedStatic:appDownload.page.offlineMapLimit')}
          </Body>
          {Platform.OS === 'web' && (
            <>
              <Body color={colors.textMuted}>
                {i18nT('sharedStatic:appDownload.page.offlineWebPath')}
              </Body>
              <LinkPressable href="/offline" style={styles.offlineWebLink}>
                <Body color={colors.primaryText} variant="strong">{i18nT('offline:settingsTitle')}</Body>
              </LinkPressable>
            </>
          )}
        </View>

        {/* How to install */}
        <View style={styles.section}>
          <Heading level={2} align="center" color={colors.text}>
            {i18nT('shared:app.app.kak_ustanovit_f9a49c93')}</Heading>
          <View style={styles.steps}>
            {STEPS.map((s, i) => (
              <View key={s.title} style={styles.step}>
                <View style={styles.stepNumber}>
                  <Body color={colors.textOnPrimary} style={styles.stepNumberText}>
                    {i + 1}
                  </Body>
                </View>
                <View style={styles.stepBody}>
                  <Heading level={3} color={colors.text}>
                    {s.title}
                  </Heading>
                  <Body color={colors.textMuted}>{s.text}</Body>
                </View>
              </View>
            ))}
          </View>

          <View style={styles.ctaWrap} testID="app-page-manual-update">
            <Heading level={3} align="center" color={colors.text}>
              {i18nT('sharedStatic:appDownload.page.manualUpdateTitle')}
            </Heading>
            <Body color={colors.textMuted}>{i18nT('sharedStatic:appDownload.page.manualUpdateVersion')}</Body>
            <Body color={colors.textMuted}>{i18nT('sharedStatic:appDownload.page.manualUpdateInstructions')}</Body>
            <AppStoreButtons source="app_page" testID="app-page-store-buttons-bottom" />
          </View>
        </View>
      </ScrollView>
    </>
  )
}

const createStyles = (colors: ThemedColors) => {
  const spacing = DESIGN_TOKENS.spacing
  const radii = DESIGN_TOKENS.radii
  const card: ViewStyle = {
    backgroundColor: colors.surface,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
  }
  return StyleSheet.create({
    scrollContent: {
      flexGrow: 1,
      backgroundColor: colors.background,
      alignItems: 'center' as const,
      paddingHorizontal: spacing.lg,
      paddingBottom: spacing.xxxl,
    },
    hero: {
      width: '100%' as const,
      maxWidth: 720,
      alignItems: 'center' as const,
      paddingTop: spacing.xxl,
      paddingBottom: spacing.xl,
      gap: spacing.md,
    },
    appIcon: {
      width: 96,
      height: 96,
      borderRadius: radii.lg,
    },
    eyebrow: {
      letterSpacing: 1.5,
    },
    heroSubtitle: {
      maxWidth: 560,
      marginTop: spacing.xs,
    },
    storeQr: { flexDirection: 'row', justifyContent: 'center', gap: 20, marginVertical: 8 },
    storeQrItem: { alignItems: 'center', gap: 4 },
    storeQrImage: { width: 144, height: 144 },
    ctaWrap: {
      alignSelf: 'stretch' as const,
      alignItems: 'center' as const,
      gap: spacing.sm,
      marginTop: spacing.md,
    },
    platformNote: {
      marginTop: spacing.xxs,
    },
    badge: {
      flexDirection: 'row' as const,
      alignItems: 'center' as const,
      gap: spacing.xs,
      marginTop: spacing.sm,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.xs,
      borderRadius: radii.xl,
      backgroundColor: colors.surfaceElevated,
      borderWidth: 1,
      borderColor: colors.border,
    },
    section: {
      width: '100%' as const,
      maxWidth: 960,
      paddingVertical: spacing.xl,
      gap: spacing.lg,
    },
    featureGrid: {
      flexDirection: 'row' as const,
      flexWrap: 'wrap' as const,
      justifyContent: 'center' as const,
      gap: spacing.md,
    },
    featureCard: {
      ...card,
      gap: spacing.xs,
    },
    featureIcon: {
      marginBottom: spacing.xxs,
    },
    featureText: {
      marginTop: spacing.xxs,
    },
    steps: {
      gap: spacing.md,
      alignSelf: 'stretch' as const,
    },
    step: {
      ...card,
      flexDirection: 'row' as const,
      alignItems: 'flex-start' as const,
      gap: spacing.md,
    },
    offlineSection: Platform.OS === 'web'
      ? webStyle({ scrollMarginTop: DEFAULT_STICKY_HEADER_HEIGHT + spacing.md })
      : {},
    offlineWebLink: {
      minHeight: 44,
      alignSelf: 'flex-start',
      justifyContent: 'center',
    },
    stepNumber: {
      width: 36,
      height: 36,
      borderRadius: 18,
      backgroundColor: colors.primary,
      alignItems: 'center' as const,
      justifyContent: 'center' as const,
    },
    stepNumberText: {
      fontWeight: '700' as const,
    },
    stepBody: {
      flex: 1,
      gap: spacing.xxs,
    },
  })
}

export default memo(AppDownloadScreen)

// #2740: head статического HTML объявляет маршрут (Expo SDK 58 пишет его из
// generateMetadata, helmet в экспорт больше не попадает); строки те же, что у экрана
export function generateMetadata() {
  return routeMetadata({
    title: i18nT(APP_DOWNLOAD_SEO.titleKey),
    description: i18nT(APP_DOWNLOAD_SEO.descriptionKey),
    canonical: APP_DOWNLOAD_SEO.path,
    image: DEFAULT_OG_IMAGE_PATH,
    ogType: 'website',
  })
}
