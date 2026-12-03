import type { Ref } from 'react'
import Feather from '@expo/vector-icons/Feather'
import { Platform, Pressable, StyleSheet, Text, View, type ViewInstance } from 'react-native'

import UserAvatar from './UserAvatar'
import { translate as i18nT } from '@/i18n'
import { webLinkPressProps } from '@/components/ui/webLinkPressProps'
import { webAccessibilityProps } from '@/utils/webProps'

/**
 * Кластер аккаунта в desktop-шапке: «Войти» и якорь меню.
 *
 * Его рисуют двое: лёгкая оболочка до первого открытия меню
 * (`CustomHeaderDesktopAccountShell`, eager-граф шапки) и само `AccountMenu`
 * после него. Кнопка и якорь живут здесь одним экземпляром (#3573): раньше это
 * были две копии, и любая правка якоря шла в обе.
 */

type AccountClusterColors = {
  primary?: string
  textMuted?: string
  textOnPrimary?: string
}

type HeaderLoginCtaProps = {
  colors: AccountClusterColors
  ctaStyles: any
  onLoginPress: () => void
}

/** «Войти» — настоящая `<a href>` (#3500); `redirect` текущей страницы добавляет `onLoginPress`. */
export function HeaderLoginCta({ colors, ctaStyles, onLoginPress }: HeaderLoginCtaProps) {
  return (
    <Pressable
      {...webLinkPressProps({ href: '/login', navigate: onLoginPress })}
      accessibilityRole="link"
      accessibilityLabel={i18nT('navigation:components.layout.CustomHeaderDesktopAccountShell.voyti_v_akkaunt_aff337b8')}
      style={({ pressed }) => [
        ctaStyles.ctaLoginButton,
        // #3573: левая половина split-кнопки, справа — стрелка меню.
        ctaStyles.ctaLoginButtonSplit,
        pressed && ctaStyles.ctaLoginButtonHover,
      ]}
      testID="header-login-cta"
    >
      <View style={ctaStyles.ctaLoginIconSlot}>
        <Feather name="log-in" size={14} color={colors.textOnPrimary} />
      </View>
      <Text style={ctaStyles.ctaLoginText}>{i18nT('navigation:components.layout.CustomHeaderDesktopAccountShell.voyti_77afdc17')}</Text>
    </Pressable>
  )
}

type HeaderAccountAnchorProps = {
  anchorRef?: Ref<ViewInstance>
  anchorStyles: any
  avatarStyles: any
  colors: AccountClusterColors
  ctaStyles: any
  displayName: string
  isAuthenticated: boolean
  /** Меню открыто: стрелка вверх, `aria-expanded`. */
  expanded?: boolean
  /** Подсветка якоря: наведение или открытое меню. */
  highlighted?: boolean
  /** Без обработчика вошедший видит статичный якорь, гость — неактивную стрелку. */
  onPress?: () => void
  onFocus?: () => void
  onHoverIn?: () => void
  onHoverOut?: () => void
  onAvatarError: () => void
  userAvatarUri: string | null
}

/**
 * Якорь меню: у гостя — стрелка справа от «Войти» (#3573, вместо отдельного
 * якоря «Гость»), у вошедшего — аватар, имя и стрелка.
 */
export function HeaderAccountAnchor({
  anchorRef,
  anchorStyles,
  avatarStyles,
  colors,
  ctaStyles,
  displayName,
  isAuthenticated,
  expanded = false,
  highlighted = false,
  onPress,
  onFocus,
  onHoverIn,
  onHoverOut,
  onAvatarError,
  userAvatarUri,
}: HeaderAccountAnchorProps) {
  const chevron = expanded ? 'chevron-up' : 'chevron-down'

  if (isAuthenticated) {
    const content = (
      <>
        <UserAvatar uri={userAvatarUri} size="md" onError={onAvatarError} />
        <Text style={avatarStyles.anchorText} numberOfLines={1}>
          {displayName}
        </Text>
        <View style={avatarStyles.chevronSlot}>
          <Feather name={chevron} size={18} color={highlighted ? colors.primary : colors.textMuted} />
        </View>
      </>
    )
    if (!onPress) return <View style={anchorStyles.anchor}>{content}</View>
    return (
      <Pressable
        ref={anchorRef}
        onPress={onPress}
        onFocus={onFocus}
        onHoverIn={onHoverIn}
        onHoverOut={onHoverOut}
        accessibilityRole="button"
        accessibilityLabel={i18nT('navigation:components.layout.CustomHeaderDesktopAccountShell.otkryt_menyu_akkaunta_value1_fb1179bc', { value1: displayName })}
        accessibilityHint={i18nT('navigation:components.layout.CustomHeaderDesktopAccountShell.otkryt_menyu_akkaunta_b24ca4ee')}
        accessibilityState={{ expanded }}
        style={({ pressed }) => [anchorStyles.anchor, (pressed || highlighted) && anchorStyles.anchorHover]}
        testID="account-menu-anchor"
        {...triggerAria(expanded)}
      >
        {content}
      </Pressable>
    )
  }

  return (
    <Pressable
      ref={anchorRef}
      onPress={onPress}
      onFocus={onFocus}
      onHoverIn={onHoverIn}
      onHoverOut={onHoverOut}
      disabled={!onPress}
      accessibilityRole="button"
      accessibilityLabel={i18nT('navigationStatic:headerGuestMenu.a11y')}
      accessibilityState={{ expanded }}
      style={({ pressed }) => [ctaStyles.ctaMenuToggle, (pressed || highlighted) && ctaStyles.ctaMenuToggleHover]}
      testID="account-menu-anchor"
      {...triggerAria(expanded)}
    >
      <Feather name={chevron} size={18} color={colors.textOnPrimary} />
    </Pressable>
  )
}

// Меню аккаунта — `DialogMenu`, поэтому всплывает диалог, а не menu.
const triggerAria = (expanded: boolean) =>
  Platform.OS === 'web' ? webAccessibilityProps({ 'aria-haspopup': 'dialog', 'aria-expanded': expanded }) : null

export const accountClusterStyles = StyleSheet.create({
  wrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    // #1879: слот аккаунта на desktop — бокс фиксированной ширины
    // (`HEADER_ACCOUNT_SLOT_WIDTH`), и обёртка обязана уметь сжиматься внутри
    // него. Иначе кластер шире резерва выпирает наружу и сдвигает соседей по
    // строке шапки вместо того, чтобы ужать якорь. Тот же слот у открытого меню (#1882).
    flexShrink: 1,
    minWidth: 0,
  },
  // #3573: у гостя «Войти» и стрелка меню — одна кнопка, без зазора.
  wrapperJoined: { gap: 0 },
})

type DesktopAccountShellProps = Omit<HeaderAccountAnchorProps, 'onPress' | 'onFocus' | 'onHoverIn' | 'expanded' | 'highlighted'> &
  HeaderLoginCtaProps & {
    onAnchorPress?: () => void
    onPreloadMenu: () => void
  }

/** Оболочка до первого открытия меню: то же, что рисует `AccountMenu`, без самого меню. */
export default function CustomHeaderDesktopAccountShell({
  onAnchorPress,
  onLoginPress,
  onPreloadMenu,
  ...anchorProps
}: DesktopAccountShellProps) {
  const { colors, ctaStyles, isAuthenticated } = anchorProps
  return (
    <View style={[accountClusterStyles.wrapper, !isAuthenticated && accountClusterStyles.wrapperJoined]}>
      {!isAuthenticated ? <HeaderLoginCta colors={colors} ctaStyles={ctaStyles} onLoginPress={onLoginPress} /> : null}
      <HeaderAccountAnchor
        {...anchorProps}
        onPress={onAnchorPress}
        onFocus={onPreloadMenu}
        onHoverIn={Platform.OS === 'web' ? onPreloadMenu : undefined}
      />
    </View>
  )
}
