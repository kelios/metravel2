import React, { memo, useMemo } from 'react'
import { View, Text, StyleSheet, Pressable, Platform, type TextProps } from 'react-native'
import { ResponsiveContainer } from '@/components/layout'
import { useRouter, type Href } from 'expo-router'
import Feather from '@expo/vector-icons/Feather'
import { useThemedColors } from '@/hooks/useTheme'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import { METRAVEL_SOCIAL_LINKS } from '@/constants/socialLinks'
import { globalFocusStyles } from '@/styles/globalFocus'
import { openExternalUrlInNewTab } from '@/utils/externalLinks'
import { webLinkPressProps, type WebLinkPressProps } from '@/components/ui/webLinkPressProps'
import { translate as i18nT } from '@/i18n'
import { useLocalizedNavHref } from '@/hooks/useLocalizedNavHref'
import { SITE_OWNER_LEGAL_NAME } from '@/constants/legal'
import { webDataSetProps } from '@/utils/webProps'


type FooterDesktopProps = {
  testID?: string
}

type LinkItem = {
  key: string
  label: string
  route?: Href
  externalUrl?: string
  icon?: React.ReactNode
}
const openURL = (url: string) =>
  openExternalUrlInNewTab(url, {
    onError: (error) => {
      if (__DEV__) {
        console.warn('[FooterDesktop] Не удалось открыть URL:', error)
      }
    },
  })

// RN-web пробрасывает suppressHydrationWarning в DOM (forwardedProps.defaultProps),
// но в TextProps React Native этого свойства нет.
const SUPPRESS_HYDRATION_WARNING = { suppressHydrationWarning: true } as unknown as TextProps

function FooterDesktop({ testID }: FooterDesktopProps) {
  const colors = useThemedColors()
  // Год в первом HTML, а не после гидратации. suppressHydrationWarning закрывает
  // единственное расхождение: статический документ, открытый уже в следующем году.
  const copyrightYear = String(new Date().getFullYear())
  const localizeHref = useLocalizedNavHref()
  const iconColor = colors.primary

  const styles = useMemo(
    () =>
      StyleSheet.create({
        base: {
          backgroundColor: colors.background,
          borderTopWidth: StyleSheet.hairlineWidth,
          borderTopColor: colors.border,
          marginTop: -1,
          width: '100%',
        },
        bar: {
          maxWidth: '100%',
          width: '100%',
          alignSelf: 'center',
          paddingHorizontal: DESIGN_TOKENS.spacing.sm,
          paddingVertical: 4,
          backgroundColor: colors.surface,
          borderRadius: 12,
          ...Platform.select({
            web: {
              boxShadow:
                (colors.boxShadows as any)?.medium ??
                '0 12px 32px rgba(0,0,0,0.18)',
            } as any,
            ios: {
              ...DESIGN_TOKENS.shadowsNative.light,
            },
            android: {
              ...DESIGN_TOKENS.shadowsNative.light,
            },
            default: {},
          }),
          ...Platform.select({
            web: {
              flexWrap: 'nowrap',
              overflowX: 'hidden',
              overflowY: 'visible',
            } as any,
          }),
        },
        topRow: {
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'nowrap',
          width: '100%',
        },
        topRight: {
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'flex-end',
          gap: 12 as any,
          flexWrap: 'nowrap',
        },
        socialRow: {
          flexDirection: 'row',
          alignItems: 'center',
          gap: 6 as any,
          flexWrap: 'nowrap',
        },
        bottomRow: {
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          width: '100%',
          marginTop: 0,
        },
        bottomLeft: {
          flexGrow: 1,
        },
        columns: {
          flexDirection: 'row',
          alignItems: 'flex-start',
          justifyContent: 'space-between',
          gap: 24,
          width: '100%',
        },
        leftColumn: {
          flex: 1,
          alignItems: 'flex-start',
        },
        rightColumn: {
          flex: 1,
          alignItems: 'flex-end',
          gap: 8,
        },
        // #3851: служебные ссылки и копирайт помещаются в одну строку на 1280 px.
        // #3901 добавляет контакты за счёт промежутков, сохраняя цели нажатия.
        utilityRow: {
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'flex-end',
          gap: 2,
          // #1999: при нехватке ширины (уже 1280px) ссылки переносятся на вторую
          // строку, а не ужимают строку копирайта с именем владельца до «…».
          flexWrap: 'wrap',
          flexShrink: 1,
        },
        leftGroup: {
          flexDirection: 'column',
          alignItems: 'flex-start',
          justifyContent: 'flex-start',
          flexShrink: 1,
        },
        iconRows: {
          flexDirection: 'column',
          alignItems: 'flex-start',
          justifyContent: 'flex-start',
          gap: 6 as any,
        },
        iconRow: {
          flexDirection: 'row',
          alignItems: 'center',
          gap: 8 as any,
          flexWrap: 'nowrap',
        },
        item: {
          alignItems: 'center',
          justifyContent: 'center',
          flexGrow: 0,
          flexShrink: 0,
          paddingHorizontal: 6,
          paddingVertical: 4,
          minWidth: DESIGN_TOKENS.touchTarget.minWidth,
          minHeight: DESIGN_TOKENS.touchTarget.minHeight,
          borderRadius: 6,
          ...Platform.select({
            web: {
              display: 'flex',
              transition: 'all 0.2s ease',
              cursor: 'pointer',
            } as any,
          }),
        },
        // #3851: текстовая ссылка ряда — узкие поля (см. бюджет ширины у utilityRow).
        itemTextLink: {
          paddingHorizontal: 1,
        },
        // Разделитель служебных ссылок — черта в промежутке ряда (gap 2 px) поверх
        // раскладки: ширина ряда не растёт, бюджет одной строки на 1280 (#3851) цел.
        // От 1440 px промежуток шире — правило `data-footer-utility-*` в app/global.css.
        utilitySeparator: {
          position: 'absolute',
          left: -1.5,
          top: '50%',
          width: 1,
          height: 12,
          marginTop: -6,
          backgroundColor: colors.borderStrong,
          ...Platform.select({ web: { pointerEvents: 'none' } as any }),
        },
        // Наведение мыши — состояние `hovered` у Pressable (#2036): ключи-псевдоклассы
        // в StyleSheet react-native-web компилирует в битое правило. Подъём снимается
        // на время нажатия — так было задумано в мёртвом ключе нажатия.
        itemHovered: { backgroundColor: colors.primarySoft },
        itemHoverLift: { transform: [{ scale: 1.05 }] },
        pressed: { opacity: 0.7 },
        itemInner: {
          alignItems: 'center',
          justifyContent: 'center',
          gap: 2,
        },
        iconBox: {
          width: 20,
          height: 20,
          alignItems: 'center',
          justifyContent: 'center',
        },
        iconTextFallback: {
          color: colors.textMuted,
          fontSize: 12,
          lineHeight: 12,
        },
        itemText: {
          color: colors.textMuted,
          fontSize: 12,
          lineHeight: 16,
          marginTop: 0,
          textAlign: 'center',
        },
        itemTextOnly: {
          marginTop: 0,
        },
        igByIcon: {
          width: 18,
          height: 18,
          alignItems: 'center',
          justifyContent: 'center',
        },
        byBadge: {
          position: 'absolute',
          right: -5,
          top: -5,
          minWidth: 12,
          height: 12,
          borderRadius: 6,
          backgroundColor: colors.primary,
          alignItems: 'center',
          justifyContent: 'center',
          overflow: 'hidden',
        },
        byBadgeText: {
          color: colors.textOnPrimary,
          fontSize: 7,
          lineHeight: 8,
          fontWeight: '700',
        },
        copy: {
          color: colors.textMuted,
          fontSize: 12,
          lineHeight: 16,
          // #1999: строка несёт зарегистрированное имя владельца для Meta —
          // она не ужимается (на 1280px иначе получала text-overflow: ellipsis).
          flexShrink: 0,
          marginLeft: DESIGN_TOKENS.spacing.sm,
        },
      }),
    [colors],
  )

  const router = useRouter()

  const renderItemContent = ({
    children,
    link,
    label,
    testID: itemTestID,
    showLabel = true,
    separatorBefore = false,
  }: {
    children?: React.ReactNode
    link: WebLinkPressProps
    label: string
    testID?: string
    showLabel?: boolean
    separatorBefore?: boolean
  }) => {
    const iconNode = React.isValidElement(children) ? (
      children
    ) : typeof children === 'string' || typeof children === 'number' ? (
      <Text style={styles.iconTextFallback}>{children}</Text>
    ) : null

    const content = (
      <View style={styles.itemInner}>
        {iconNode ? <View style={styles.iconBox}>{iconNode}</View> : null}
        {showLabel ? (
          <Text
            style={[styles.itemText, !children ? styles.itemTextOnly : null]}
            numberOfLines={1}
            ellipsizeMode="tail"
          >
            {label}
          </Text>
        ) : null}
      </View>
    )

    return (
      <Pressable
        {...link}
        accessibilityRole="link"
        accessibilityLabel={label}
        testID={itemTestID}
        style={({ pressed, hovered }) => [
          styles.item,
          !iconNode && styles.itemTextLink,
          hovered && styles.itemHovered,
          hovered && !pressed && styles.itemHoverLift,
          pressed && styles.pressed,
          globalFocusStyles.focusable,
        ]}
      >
        {separatorBefore ? (
          <View
            style={styles.utilitySeparator}
            aria-hidden
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            testID="footer-utility-separator"
            {...webDataSetProps({ footerUtilitySeparator: 'true' })}
          />
        ) : null}
        {content}
      </Pressable>
    )
  }

  const utilityLinks: LinkItem[] = [
    { key: 'quests', label: i18nT('navigation:components.layout.FooterDesktop.kvesty_a13429c0'), route: localizeHref('/quests') },
    { key: 'app', label: i18nT('navigation:components.layout.FooterDesktop.prilozhenie_ac8200d5'), route: '/app' as any },
    { key: 'about', label: i18nT('navigation:components.layout.FooterDesktop.o_sayte_f17fcfd7'), route: '/about' as any },
    { key: 'contact', label: i18nT('navigationStatic:breadcrumb.contact'), route: '/contact' },
    { key: 'privacy', label: i18nT('navigation:components.layout.FooterDesktop.politika_569007d9'), route: '/privacy' as any },
    { key: 'cookies', label: i18nT('navigation:components.layout.FooterDesktop.cookies_52e35ac6'), route: '/cookies' as any },
    { key: 'terms', label: i18nT('navigation:components.layout.FooterDesktop.soglashenie_eed97b3c'), route: '/terms' as any },
    { key: 'disclaimer', label: i18nT('navigation:components.layout.FooterDesktop.otkaz_ot_otvetstvennosti_a7924dad'), route: '/disclaimer' as any },
    { key: 'community-rules', label: i18nT('navigation:components.layout.FooterDesktop.pravila_soobschestva_3fc378a4'), route: '/community-rules' as any },
    { key: 'trip-rules', label: i18nT('navigation:components.layout.FooterDesktop.pravila_poezdok_0224bc25'), route: '/trip-rules' as any },
  ]

  const social: LinkItem[] = [
    {
      key: 'fb',
      label: i18nT('navigation:components.layout.FooterDesktop.facebook_713f1553'),
      externalUrl: METRAVEL_SOCIAL_LINKS.facebook,
      icon: <Feather name="facebook" size={18} color={iconColor} />,
    },
    {
      key: 'tt',
      label: i18nT('navigation:components.layout.FooterDesktop.tiktok_87c3a282'),
      externalUrl: METRAVEL_SOCIAL_LINKS.tiktok,
      icon: <Feather name="music" size={18} color={iconColor} />,
    },
    {
      key: 'ig',
      label: i18nT('navigation:components.layout.FooterDesktop.instagram_8c5228c3'),
      externalUrl: METRAVEL_SOCIAL_LINKS.instagram,
      icon: <Feather name="instagram" size={18} color={iconColor} />,
    },
    {
      key: 'yt',
      label: i18nT('navigation:components.layout.FooterDesktop.youtube_11ee4fb1'),
      externalUrl: METRAVEL_SOCIAL_LINKS.youtube,
      icon: <Feather name="youtube" size={18} color={iconColor} />,
    },
  ]

  const renderItem = (item: LinkItem, opts?: { showLabel?: boolean; separatorBefore?: boolean }) => (
    <React.Fragment key={item.key}>
      {renderItemContent({
        testID: `footer-item-${item.key}`,
        // #3500: настоящий `<a href>` вместо `<div role="link">` — и для краулера, и для средней кнопки.
        link: item.externalUrl
          ? webLinkPressProps({ href: item.externalUrl, external: true, openNative: (url) => void openURL(url) })
          : item.route
            ? webLinkPressProps({ href: String(item.route), navigate: () => router.push(item.route as any) })
            : {},
        label: item.label,
        showLabel: opts?.showLabel,
        separatorBefore: opts?.separatorBefore,
        children: item.icon,
      })}
    </React.Fragment>
  )

  return (
    <View style={styles.base} testID={testID || 'footer-desktop'}>
      <ResponsiveContainer
        maxWidth="full"
        padding={false}
        paddingHorizontal={false}
        paddingVertical={false}
      >
        <View style={styles.bar} testID="footer-desktop-bar">
          <View style={styles.topRow}>
            <View style={styles.socialRow}>
              {social.map((i) => renderItem(i, { showLabel: false }))}
            </View>

            <View style={styles.utilityRow} {...webDataSetProps({ footerUtilityRow: 'true' })}>
              {utilityLinks.map((i, index) => renderItem(i, { separatorBefore: index > 0 }))}
            </View>

            <Text style={styles.copy} numberOfLines={1} {...SUPPRESS_HYDRATION_WARNING}>
              {i18nT('navigation:components.layout.FooterDesktop.metravel_2020_1c77d748')}{copyrightYear}{' · '}{SITE_OWNER_LEGAL_NAME}
            </Text>
          </View>
        </View>
      </ResponsiveContainer>
    </View>
  )
}

export default memo(FooterDesktop)
