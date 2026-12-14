import React from 'react';
import { Platform, Pressable, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { Paragraph } from '@/ui/paper';
import Feather from '@expo/vector-icons/Feather';
import { useAboutStyles } from './aboutStyles';
import { globalFocusStyles } from '@/styles/globalFocus';
import { useThemedColors } from '@/hooks/useTheme';
import { translate as i18nT } from '@/i18n'
import { useTranslation } from '@/i18n/LocaleProvider'
import { SCREEN_HEADER_DESKTOP_PROPS } from '@/utils/webProps'
import { SITE_OWNER_LEGAL_NAME } from '@/constants/legal'
import { COOKIE_SETTINGS_ROUTE, isNavRouteAvailable } from '@/constants/platformNavRoutes'
import { webLinkPressProps } from '@/components/ui/webLinkPressProps'


type Props = {
  isPageHeading?: boolean;
  hideTitle?: boolean;
  style?: StyleProp<ViewStyle>;
  email: string;
  onSendMail: () => void;
  onOpenUrl: (url: string) => void;
  onOpenPrivacy: () => void;
  onOpenCookies: () => void;
  /** Адрес страницы политики — `href` ссылки на web (#3511), туда же ведёт `onOpenPrivacy`. */
  privacyHref: string;
  /** Адрес настроек cookies — `href` ссылки на web (#3511), туда же ведёт `onOpenCookies`. */
  cookiesHref: string;
  authorProfileLink?: { href: string; name: string; navigate: () => void };
  shareTravelLink?: { href: string; text: string; navigate: () => void };
  socialLinks: { facebook: string; instagram: string; tiktok: string; youtube: string };
  versionInfo?: {
    appVersion: string;
    displayVersion?: string;
    webBuildVersion?: string;
  };
};

export const AboutIntroCard: React.FC<Props> = ({
  isPageHeading = false,
  hideTitle = false,
  style,
  email,
  onSendMail,
  onOpenUrl,
  onOpenPrivacy,
  onOpenCookies,
  privacyHref,
  cookiesHref,
  authorProfileLink,
  shareTravelLink,
  socialLinks,
  versionInfo,
}) => {
  const styles = useAboutStyles();
  const colors = useThemedColors();
  const { t } = useTranslation();
  const isWebPageHeading = Platform.OS === 'web' && isPageHeading;
  return (
  <View style={[styles.infoCard, style]}>
    {hideTitle ? null : (
    <View style={styles.cardHeader} {...(isPageHeading ? SCREEN_HEADER_DESKTOP_PROPS : null)}>
      <Text
        style={styles.cardTitle}
        accessibilityRole={isWebPageHeading ? 'header' : undefined}
        aria-level={isWebPageHeading ? 1 : undefined}
      >
        {i18nT('home:components.about.AboutIntroCard.o_proekte_d94d47ff')}
      </Text>
    </View>
    )}
    <Paragraph style={styles.paragraph}>
      {i18nT('home:components.about.AboutIntroCard.metravel_by_eto_nekommercheskiy_proekt_dlya__875e611a')}</Paragraph>

    {authorProfileLink && (
      <>
        <View style={styles.sectionDivider} />
        <Text style={styles.sectionTitle} accessibilityRole="header" aria-level={2}>
          {t('home:components.about.AboutIntroCard.authorHeading')}
        </Text>
        <View style={styles.utilityLinksRow}>
          <Pressable
            {...webLinkPressProps(authorProfileLink)}
            accessibilityRole="link"
            style={({ pressed }) => [styles.textLink, pressed && styles.textLinkPressed, globalFocusStyles.focusable]}
          >
            <Text style={styles.textLinkLabel}>
              {t('home:components.about.AboutIntroCard.authorProfile', { name: authorProfileLink.name })}
            </Text>
          </Pressable>
        </View>
      </>
    )}

    <View style={styles.sectionDivider} />

    <Text style={styles.sectionTitle}>{i18nT('home:components.about.AboutIntroCard.kak_podelitsya_puteshestviem_02c033d2')}</Text>
    <View style={styles.stepsList} accessibilityRole="list">
      {[i18nT('home:components.about.AboutIntroCard.registriruemsya_32afe09e'), i18nT('home:components.about.AboutIntroCard.dobavlyaem_svoe_puteshestvie_00e90afd'), i18nT('home:components.about.AboutIntroCard.stavim_status_opublikovat_3562dad7'), i18nT('home:components.about.AboutIntroCard.zhdem_moderatsii_do_24_chasov_e79a615e'), i18nT('home:components.about.AboutIntroCard.hotite_v_instagram_napishite_v_direkt_metrav_2250a3fe')].map(
        (text, idx) => (
          <View
            key={text}
            style={styles.stepItem}
            {...(Platform.OS === 'web' ? ({ role: 'listitem' } as any) : {})}
          >
            <View style={styles.stepNumber}>
              <Text style={styles.stepNumberText}>{idx + 1}</Text>
            </View>
            <Text style={styles.stepText}>{text}</Text>
          </View>
        ),
      )}
    </View>
    {shareTravelLink && (
      <View style={styles.utilityLinksRow}>
        <Pressable
          {...webLinkPressProps(shareTravelLink)}
          accessibilityRole="link"
          style={({ pressed }) => [styles.textLink, pressed && styles.textLinkPressed, globalFocusStyles.focusable]}
          testID="contact-share-travel-link"
        >
          <Text style={styles.textLinkLabel}>{shareTravelLink.text}</Text>
        </Pressable>
      </View>
    )}

    <View style={styles.sectionDivider} />

    <View style={styles.footerInfo}>
      <Text style={styles.footerText}>
        {i18nT('home:components.about.AboutIntroCard.proekt_zapuschen_v_iyune_2020_ispolzovanie_m_39f4469b')}</Text>
      <Text style={styles.footerText} testID="about-site-owner">
        {i18nT('home:components.about.AboutIntroCard.vladelets_sayta_value1_5dd33620', { value1: SITE_OWNER_LEGAL_NAME })}</Text>
      {versionInfo ? (
        <View style={styles.versionInfoBlock} testID="about-app-version">
          <Text style={styles.footerText}>{i18nT('home:components.about.AboutIntroCard.versionLine', { value1: versionInfo.displayVersion ?? versionInfo.appVersion })}</Text>
          {versionInfo.webBuildVersion ? (
            <Text style={styles.footerText}>{i18nT('home:components.about.AboutIntroCard.webBuildLine', { value1: versionInfo.webBuildVersion })}</Text>
          ) : null}
        </View>
      ) : null}
      <Text style={styles.contactLabel}>{i18nT('home:components.about.AboutIntroCard.idei_otzyvy_i_predlozheniya_edfb63c0')}</Text>
      <Pressable
        onPress={onSendMail}
        accessibilityRole="button"
        accessibilityLabel={i18nT('home:components.about.AboutIntroCard.napisat_na_elektronnuyu_pochtu_76b9ee8d')}
        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        style={({ pressed }) => [styles.emailButton, pressed && styles.emailButtonPressed]}
      >
        <Feather name="mail" size={18} color={colors.primaryDark} />
        <Text style={styles.emailText}>{email}</Text>
      </Pressable>

      <View style={styles.linksBlock}>
        <View style={styles.socialRow}>
          <Pressable
            {...webLinkPressProps({ href: socialLinks.facebook, external: true, openNative: onOpenUrl })}
            accessibilityRole="link"
            accessibilityLabel={i18nT('home:components.about.AboutIntroCard.metravel_v_facebook_86f418cf')}
            hitSlop={8}
            style={({ pressed }) => [
              styles.iconLink,
              pressed && styles.iconLinkPressed,
              globalFocusStyles.focusable,
            ]}
          >
            <Feather name="facebook" size={18} color={colors.primaryDark} />
          </Pressable>
          <Pressable
            {...webLinkPressProps({ href: socialLinks.tiktok, external: true, openNative: onOpenUrl })}
            accessibilityRole="link"
            accessibilityLabel={i18nT('home:components.about.AboutIntroCard.metravel_v_tiktok_b06b21ca')}
            hitSlop={8}
            style={({ pressed }) => [
              styles.iconLink,
              pressed && styles.iconLinkPressed,
              globalFocusStyles.focusable,
            ]}
          >
            <Feather name="music" size={18} color={colors.primaryDark} />
          </Pressable>
          <Pressable
            {...webLinkPressProps({ href: socialLinks.instagram, external: true, openNative: onOpenUrl })}
            accessibilityRole="link"
            accessibilityLabel={i18nT('home:components.about.AboutIntroCard.metravel_v_instagram_6aa1dba0')}
            hitSlop={8}
            style={({ pressed }) => [
              styles.iconLink,
              pressed && styles.iconLinkPressed,
              globalFocusStyles.focusable,
            ]}
          >
            <Feather name="instagram" size={18} color={colors.primaryDark} />
          </Pressable>
          <Pressable
            {...webLinkPressProps({ href: socialLinks.youtube, external: true, openNative: onOpenUrl })}
            accessibilityRole="link"
            accessibilityLabel={i18nT('home:components.about.AboutIntroCard.metravel_na_youtube_fabb3ad5')}
            hitSlop={8}
            style={({ pressed }) => [
              styles.iconLink,
              pressed && styles.iconLinkPressed,
              globalFocusStyles.focusable,
            ]}
          >
            <Feather name="youtube" size={18} color={colors.primaryDark} />
          </Pressable>
        </View>

        <View style={styles.utilityLinksRow}>
          <Pressable
            {...webLinkPressProps({ href: privacyHref, navigate: onOpenPrivacy })}
            accessibilityRole="link"
            accessibilityLabel={i18nT('home:components.about.AboutIntroCard.politika_konfidentsialnosti_19e147e0')}
            hitSlop={8}
            style={({ pressed }) => [styles.textLink, pressed && styles.textLinkPressed, globalFocusStyles.focusable]}
          >
            <Text style={styles.textLinkLabel}>{i18nT('home:components.about.AboutIntroCard.politika_konfidentsialnosti_19e147e0')}</Text>
          </Pressable>
          {/* Настройки cookies — только на сайте: в приложении cookie-UI нет (#2135). */}
          {isNavRouteAvailable(COOKIE_SETTINGS_ROUTE) ? (
            <Pressable
              {...webLinkPressProps({ href: cookiesHref, navigate: onOpenCookies })}
              accessibilityRole="link"
              accessibilityLabel={i18nT('home:components.about.AboutIntroCard.nastroyki_cookies_a10130ce')}
              hitSlop={8}
              style={({ pressed }) => [styles.textLink, pressed && styles.textLinkPressed, globalFocusStyles.focusable]}
            >
              <Text style={styles.textLinkLabel}>{i18nT('home:components.about.AboutIntroCard.nastroyki_cookies_a10130ce')}</Text>
            </Pressable>
          ) : null}
        </View>
      </View>
    </View>
  </View>
  );
};
