import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native'
import Feather from '@expo/vector-icons/Feather'
import { router, usePathname, type Href } from 'expo-router'

import { DialogMenu } from '@/ui/paper'
import ThemeToggle from '@/components/layout/ThemeToggle'
import SeasonalThemeToggle from '@/components/layout/SeasonalThemeToggle'
import AccountMenuSection from './AccountMenuSection'
import UserAvatar from './UserAvatar'
import {
  createAnchorStyles,
  createAvatarStyles,
  createCtaLoginStyles,
  createMenuStyles,
} from './headerStyles'
import NavigationIcon from './NavigationIcon'
import LinkPressable, { shouldHandleLinkClick, type LinkPressEvent } from '@/components/ui/LinkPressable'

import { useAuth } from '@/context/AuthContext'
import { useFavorites } from '@/context/FavoritesContext'
import { useDeferredUnreadCount } from '@/hooks/useDeferredUnreadCount'
import { useAvatarUri } from '@/hooks/useAvatarUri'
import {
  DOCUMENT_NAV_ITEMS,
  PRIMARY_HEADER_NAV_ITEMS,
  SECONDARY_HEADER_NAV_ITEMS,
  SUPPLEMENTARY_NAV_ITEMS,
  type HeaderNavItem,
} from '@/constants/headerNavigation'
import { isNavRouteAvailable } from '@/constants/platformNavRoutes'
import { handleHeaderNavPress } from './customHeaderNavModel'
import { useThemedColors } from '@/hooks/useTheme'
import { useLocalizedNavHref } from '@/hooks/useLocalizedNavHref'
import { buildLoginHref } from '@/utils/authNavigation'
import { buildAccountMenuModel, runAccountMenuTarget, type AccountMenuEntry } from './accountMenuModel'
import type { NavigationIconName } from '@/constants/navigationIcons'
import { translate as i18nT } from '@/i18n'
import { webLinkPressProps } from '@/components/ui/webLinkPressProps'


const IS_WEB = Platform.OS === 'web'
const EXTERNAL_HREF_ATTRS = { target: '_blank', rel: 'noopener' }

type AccountMenuProps = {
  initialOpenKey?: number
}

type ExpandedSections = {
  navigation: boolean
  travels: boolean
  account: boolean
  theme: boolean
  documents: boolean
}

type MenuLinkItem = {
  key: string
  title: string
  path?: string
  /** Абсолютный URL пункта навигации: открывается общей моделью шапки. */
  external?: boolean
  icon: NavigationIconName
  onPress?: () => void
  strong?: boolean
  iconColor?: string
  leadingNode?: React.ReactNode
  accessibilityLabel?: string
}

type MenuStyles = ReturnType<typeof createMenuStyles>
type ThemedColors = ReturnType<typeof useThemedColors>

// Пункт меню из общего списка шапки. Подпись — геттер: читается при показе, а не
// при загрузке модуля (#2156). Иначе в список ложилась строка языка по умолчанию
// (RU), а сохранённый язык на native восстанавливается из AsyncStorage позже —
// на iPad в EN «Навигация» оставалась русской. Guard семейства —
// `__tests__/i18n/moduleScopeLabelGovernance.test.ts`.
const toHeaderNavLink = (keyPrefix: 'nav' | 'doc') => (item: HeaderNavItem): MenuLinkItem => ({
  key: `${keyPrefix}-${item.path}`,
  get title() { return item.label },
  path: item.path,
  external: item.external,
  icon: item.icon,
})

// #2779: дополнительные пункты («Статьи», «Хочу поехать», «Вы смотрели», «О сайте») —
// общий список `SUPPLEMENTARY_NAV_ITEMS`, тот же, что у листа «Ещё» телефона.
const STATIC_NAV_LINKS: MenuLinkItem[] = [
  ...PRIMARY_HEADER_NAV_ITEMS.map(toHeaderNavLink('nav')),
  ...SUPPLEMENTARY_NAV_ITEMS.map(toHeaderNavLink('nav')),
  ...SECONDARY_HEADER_NAV_ITEMS.map(toHeaderNavLink('nav')),
]

// «Документы» — тот же список, что в мобильном меню шапки (`DOCUMENT_NAV_ITEMS`);
// пункты, недоступные на платформе (настройки cookies на native, #2135), отсекает
// общая политика `isNavRouteAvailable` в `renderLinks`.
const toDocumentLink = toHeaderNavLink('doc')

const wrapperStyles = StyleSheet.create({
  ctaWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    // #1882: open-menu path sits in the same fixed desktop account slot as the
    // closed shell. Without shrink the PL guest cluster overflows left.
    flexShrink: 1,
    minWidth: 0,
  },
  badgeAnchor: { position: 'relative' },
  menuLink: {
    flexDirection: 'row',
    alignItems: 'center',
    // menuItem centers along the main axis for vertical alignment in its default
    // column direction; in this row direction that would center icon+label
    // horizontally, so pin the row to the left edge.
    justifyContent: 'flex-start',
    gap: 12,
    paddingHorizontal: 12,
  },
  menuLinkPressed: { opacity: 0.72 },
})

const badgeStyles = StyleSheet.create({
  badge: {
    position: 'absolute',
    top: -4,
    right: -6,
    borderRadius: 8,
    minWidth: 16,
    height: 16,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  badgeText: { fontSize: 10, fontWeight: '700' },
})

function UnreadBadge({ count, colors }: { count: number; colors: ThemedColors }) {
  if (count <= 0) return null
  return (
    <View style={[badgeStyles.badge, { backgroundColor: colors.primary }]}>
      <Text style={[badgeStyles.badgeText, { color: colors.textOnPrimary }]}>
        {count > 99 ? '99+' : count}
      </Text>
    </View>
  )
}

function MessageMenuIcon({
  count,
  colors,
  defaultColor,
}: {
  count: number
  colors: ThemedColors
  defaultColor: string
}) {
  return (
    <View style={wrapperStyles.badgeAnchor}>
      <Feather name="mail" size={20} color={count > 0 ? colors.primary : defaultColor} />
      <UnreadBadge count={count} colors={colors} />
    </View>
  )
}

// #3367: на web пункт с внутренним адресом — настоящая `<a href>` (адрес в языке
// интерфейса, `useLocalizedNavHref`), как ссылки шапки: открывается в новой
// вкладке и виден в DOM. Обычный клик остаётся переходом меню (`onNavigate`).
function MenuLink({
  item,
  styles,
  defaultIconColor,
  onNavigate,
  href,
}: {
  item: MenuLinkItem
  styles: MenuStyles
  defaultIconColor: string
  onNavigate: (path: string, external?: boolean) => void
  href?: string
}) {
  const navigate =
    item.onPress ?? (item.path ? () => onNavigate(item.path!, item.external) : undefined)
  const anchored = Platform.OS === 'web' && href !== undefined
  // `allowBlankTarget`: у внешнего пункта `<a target=_blank>` обычный клик тоже остаётся
  // переходом меню — иначе браузер открыл бы вкладку сам, а меню осталось бы открытым.
  const onLinkPress = (event: LinkPressEvent) => {
    if (!shouldHandleLinkClick(event, true)) return
    event.preventDefault()
    navigate?.()
  }
  const content = (
    <>
      {item.leadingNode ?? (
          <NavigationIcon
            name={item.icon}
            size={20}
            color={item.iconColor ?? defaultIconColor}
          />
      )}
      <Text style={item.strong ? styles.menuItemTitleStrong : styles.menuItemTitle}>
        {item.title}
      </Text>
    </>
  )
  const accessibilityLabel = item.accessibilityLabel ?? item.title
  // `onPress` сам отменяет событие обычного клика, поэтому `LinkPressable` не делает
  // своего `router.push`: переход остаётся за меню (`onNavigate`), а Cmd/Ctrl-клик
  // браузер открывает по `href` в новой вкладке.
  if (anchored) {
    return (
      <LinkPressable
        href={href as Href}
        onPress={onLinkPress}
        accessibilityLabel={accessibilityLabel}
        style={[styles.menuItem, wrapperStyles.menuLink]}
      >
        {content}
      </LinkPressable>
    )
  }
  // #3511: на web сюда доходит пункт с адресом без `href` выше (внешний) — тоже `<a href>`;
  // без адреса это действие, а не ссылка. На native — только переход меню.
  const linkProps = IS_WEB && item.path
    ? { href: item.path, hrefAttrs: item.external ? EXTERNAL_HREF_ATTRS : undefined, onPress: onLinkPress }
    : { onPress: navigate }
  return (
    <Pressable
      {...linkProps}
      accessibilityRole={item.path ? 'link' : 'button'}
      accessibilityLabel={accessibilityLabel}
      style={({ pressed }) => [styles.menuItem, wrapperStyles.menuLink, pressed && wrapperStyles.menuLinkPressed]}
    >
      {content}
    </Pressable>
  )
}

function AccountMenu({ initialOpenKey = 0 }: AccountMenuProps) {
  const { isAuthenticated, isSuperuser, username, logout, userId, userAvatar, profileRefreshToken } = useAuth()
  const { favorites } = useFavorites()
  const colors = useThemedColors()

  const shouldOpenInitially = initialOpenKey > 0
  const [visible, setVisible] = useState(shouldOpenInitially)
  const [hovered, setHovered] = useState(false)
  const { avatarUri, setAvatarLoadError } = useAvatarUri({ userAvatar, profileRefreshToken })
  const { count: unreadCount } = useDeferredUnreadCount(isAuthenticated && visible, visible)
  const pathname = usePathname()
  const lastHandledInitialOpenKeyRef = useRef(shouldOpenInitially ? initialOpenKey : 0)

  const [expandedSections, setExpandedSections] = useState<ExpandedSections>({
    // The authenticated web menu now has enough destinations that opening all
    // primary sections exceeds the panel's viewport limit. Keep one section open
    // there; native retains its existing expanded state.
    navigation: !IS_WEB,
    travels: !IS_WEB,
    account: true,
    theme: false,
    documents: false,
  })

  const anchorStyles = useMemo(() => createAnchorStyles(colors), [colors])
  const avatarStyles = useMemo(() => createAvatarStyles(colors), [colors])
  const ctaStyles = useMemo(() => createCtaLoginStyles(colors), [colors])
  const menuStyles = useMemo(() => createMenuStyles(colors), [colors])

  const openMenu = useCallback(() => setVisible(true), [])
  const closeMenu = useCallback(() => setVisible(false), [])

  useEffect(() => {
    if (initialOpenKey <= 0) return
    if (lastHandledInitialOpenKeyRef.current === initialOpenKey) return
    lastHandledInitialOpenKeyRef.current = initialOpenKey
    setVisible(true)
  }, [initialOpenKey])

  const toggleSection = useCallback((section: keyof ExpandedSections) => {
    setExpandedSections((prev) => {
      if (!IS_WEB) return { ...prev, [section]: !prev[section] }

      const nextExpanded = !prev[section]
      return {
        navigation: false,
        travels: false,
        account: false,
        theme: false,
        documents: false,
        [section]: nextExpanded,
      }
    })
  }, [])

  // Внешний пункт (абсолютный URL) — через общую модель шапки, как в мобильном
  // меню: `router.push` с абсолютным URL на native уводил его в Safari мимо
  // `utils/externalLinks.ts`, где ссылка на наш сайт открывается в приложении.
  const localizeHref = useLocalizedNavHref()
  const navigate = useCallback(
    (path: string, external?: boolean) => {
      closeMenu()
      handleHeaderNavPress(router, String(localizeHref(path as Href)), external, pathname)
    },
    [closeMenu, localizeHref, pathname],
  )

  const handleLogout = useCallback(async () => {
    // Закрываем меню ДО await: logout() синхронно инвалидирует auth-состояние и
    // ре-рендерит/размонтирует это меню — пост-await closeMenu() был бы setState на
    // размонтированном, а навигация гонилась бы с авто-редиректом смены auth.
    closeMenu()
    if (await logout()) router.push('/' as any)
  }, [logout, closeMenu])

  const handleLogin = useCallback(
    () => navigate(buildLoginHref({ intent: 'menu' })),
    [navigate],
  )

  const menuModel = useMemo(
    () =>
      buildAccountMenuModel({
        surface: 'desktop',
        platform: Platform.OS,
        isAuthenticated,
        isSuperuser,
        userId,
        username,
        favoritesCount: favorites.length,
        unreadCount,
      }),
    [favorites.length, isAuthenticated, isSuperuser, unreadCount, userId, username],
  )

  const toMenuLinkItem = useCallback(
    (entry: AccountMenuEntry): MenuLinkItem => {
      const hasUnread = (entry.unreadCount ?? 0) > 0
      return {
        key: entry.key,
        title: entry.title,
        accessibilityLabel: entry.accessibilityLabel,
        icon: entry.icon,
        path: entry.target.kind === 'route' ? entry.target.path : undefined,
        onPress: () =>
          runAccountMenuTarget(entry.target, 'desktop', {
            navigate,
            openExternal: (url) => {
              closeMenu()
              handleHeaderNavPress(router, url, true)
            },
            logout: () => void handleLogout(),
          }),
        strong: hasUnread,
        leadingNode:
          entry.unreadCount !== undefined ? (
            <MessageMenuIcon count={entry.unreadCount} colors={colors} defaultColor={colors.textMuted} />
          ) : undefined,
      }
    },
    [closeMenu, colors, handleLogout, navigate],
  )

  const guestItems = useMemo(() => menuModel.guest.map(toMenuLinkItem), [menuModel, toMenuLinkItem])
  const travelItems = useMemo(() => menuModel.travels.map(toMenuLinkItem), [menuModel, toMenuLinkItem])
  const accountItems = useMemo(() => menuModel.account.map(toMenuLinkItem), [menuModel, toMenuLinkItem])
  const profileItem = useMemo<MenuLinkItem | null>(
    () =>
      menuModel.profile
        ? { ...toMenuLinkItem(menuModel.profile), strong: true, iconColor: colors.primaryText }
        : null,
    [colors.primaryText, menuModel, toMenuLinkItem],
  )

  const displayName = isAuthenticated && username ? username : i18nT('navigation:components.layout.AccountMenu.gost_3cdc2ca8')
  const anchorLabel = i18nT('navigation:components.layout.AccountMenu.otkryt_menyu_akkaunta_value1_21f7b65f', { value1: displayName })
  const defaultIconColor = colors.textMuted
  const documentItems = (DOCUMENT_NAV_ITEMS ?? []).map(toDocumentLink)

  const renderLinks = (items: MenuLinkItem[]) =>
    items
      .filter((item) => !item.path || isNavRouteAvailable(item.path))
      .map((item) => (
        <MenuLink
          key={item.key}
          item={item}
          styles={menuStyles}
          defaultIconColor={defaultIconColor}
          onNavigate={navigate}
          href={item.path && !item.external ? String(localizeHref(item.path as Href)) : undefined}
        />
      ))

  return (
    <View style={wrapperStyles.ctaWrapper}>
      {!isAuthenticated && (
        <Pressable
          // #3500: настоящий `<a href>`; `redirect` текущей страницы добавляет `handleLogin`.
          {...webLinkPressProps({ href: '/login', navigate: handleLogin })}
          accessibilityRole="link"
          accessibilityLabel={i18nT('navigation:components.layout.AccountMenu.voyti_v_akkaunt_db700823')}
          style={({ pressed }) => [
            ctaStyles.ctaLoginButton,
            pressed && ctaStyles.ctaLoginButtonHover,
          ]}
          testID="header-login-cta"
        >
          <Feather name="log-in" size={14} color={colors.textOnPrimary} />
          <Text style={ctaStyles.ctaLoginText}>{i18nT('navigation:components.layout.AccountMenu.voyti_d3fdfdb5')}</Text>
        </Pressable>
      )}

      <DialogMenu
        visible={visible}
        onDismiss={closeMenu}
        accessibilityLabel={anchorLabel}
        contentStyle={[
          menuStyles.menuContent,
          { backgroundColor: colors.surface, borderColor: colors.borderLight },
        ]}
        anchor={
          <Pressable
            onPress={openMenu}
            onHoverIn={IS_WEB ? () => setHovered(true) : undefined}
            onHoverOut={IS_WEB ? () => setHovered(false) : undefined}
            accessibilityRole="button"
            accessibilityLabel={anchorLabel}
            accessibilityHint={i18nT('navigation:components.layout.AccountMenu.otkryt_menyu_akkaunta_4d1ebb59')}
            accessibilityState={{ expanded: visible }}
            style={({ pressed }) => [
              anchorStyles.anchor,
              (hovered || pressed || visible) && anchorStyles.anchorHover,
            ]}
            testID="account-menu-anchor"
            {...(IS_WEB
              ? ({ 'aria-haspopup': 'dialog', 'aria-expanded': visible } as any)
              : {})}
          >
            <UserAvatar
              uri={isAuthenticated ? avatarUri : null}
              size="md"
              onError={() => setAvatarLoadError(true)}
            />
            <Text style={avatarStyles.anchorText} numberOfLines={1}>
              {displayName}
            </Text>
            <View style={avatarStyles.chevronSlot}>
              <Feather
                name={visible ? 'chevron-up' : 'chevron-down'}
                size={18}
                color={visible || hovered ? colors.primary : colors.textMuted}
              />
            </View>
          </Pressable>
        }
      >
        {!isAuthenticated ? (
          <>
            {renderLinks(guestItems)}
            <View style={menuStyles.sectionDivider} />
            <Text style={menuStyles.sectionTitle}>{i18nT('navigation:components.layout.AccountMenu.navigatsiya_13ffe5a4')}</Text>
            {renderLinks(STATIC_NAV_LINKS)}
            <View style={menuStyles.sectionDivider} />
            <Text style={menuStyles.sectionTitle}>{i18nT('navigation:components.layout.AccountMenu.tema_oformleniya_06b0d02a')}</Text>
            <View style={menuStyles.themeSection}>
              <ThemeToggle compact />
              <SeasonalThemeToggle compact />
            </View>
            <View style={menuStyles.sectionDivider} />
            <Text style={menuStyles.sectionTitle}>{i18nT('navigation:components.layout.AccountMenu.dokumenty_9a7a7063')}</Text>
            {renderLinks(documentItems)}
          </>
        ) : (
          <>
            {profileItem ? (
              <MenuLink
                item={profileItem}
                styles={menuStyles}
                defaultIconColor={defaultIconColor}
                onNavigate={navigate}
                href={profileItem.path ? String(localizeHref(profileItem.path as Href)) : undefined}
              />
            ) : null}

            <AccountMenuSection
              title={i18nT('navigation:components.layout.AccountMenu.puteshestviya_28956c1f')}
              expanded={expandedSections.travels}
              onToggle={() => toggleSection('travels')}
              colors={colors}
              styles={menuStyles}
            >
              {renderLinks(travelItems)}
            </AccountMenuSection>

            <AccountMenuSection
              title={i18nT('navigation:components.layout.AccountMenu.akkaunt_1a726b3b')}
              expanded={expandedSections.account}
              onToggle={() => toggleSection('account')}
              colors={colors}
              styles={menuStyles}
            >
              {renderLinks(accountItems)}
            </AccountMenuSection>

            <AccountMenuSection
              title={i18nT('navigation:components.layout.AccountMenu.navigatsiya_13ffe5a4')}
              expanded={expandedSections.navigation}
              onToggle={() => toggleSection('navigation')}
              colors={colors}
              styles={menuStyles}
            >
              {renderLinks(STATIC_NAV_LINKS)}
            </AccountMenuSection>

            <AccountMenuSection
              title={i18nT('navigation:components.layout.AccountMenu.tema_oformleniya_06b0d02a')}
              expanded={expandedSections.theme}
              onToggle={() => toggleSection('theme')}
              colors={colors}
              styles={menuStyles}
            >
              <View style={menuStyles.themeSection}>
                <ThemeToggle compact />
                <SeasonalThemeToggle compact />
              </View>
            </AccountMenuSection>

            <AccountMenuSection
              title={i18nT('navigation:components.layout.AccountMenu.dokumenty_9a7a7063')}
              expanded={expandedSections.documents}
              onToggle={() => toggleSection('documents')}
              colors={colors}
              styles={menuStyles}
            >
              {renderLinks(documentItems)}
            </AccountMenuSection>
          </>
        )}
      </DialogMenu>
    </View>
  )
}

export default React.memo(AccountMenu)
