import React, { useCallback, useEffect, useMemo, useRef } from 'react';
import { View, Text, StyleSheet, Pressable, Platform, type PressableProps, type ScrollViewInstance } from 'react-native';
import Feather from '@expo/vector-icons/Feather';
import EdgeFadeScrollRow from '@/components/ui/EdgeFadeScrollRow';
import { useThemedColors } from '@/hooks/useTheme';
import { DESIGN_TOKENS } from '@/constants/designSystem';
import { useResponsive } from '@/hooks/useResponsive';
import { globalFocusStyles } from '@/styles/globalFocus';
import { translate as i18nT } from '@/i18n'
import { isPhoneLayout } from '@/utils/phoneLayout';
import { getTabA11yProps, getTabListA11yProps } from '@/utils/a11yTabRoles';


export type ProfileTabKey =
  | 'overview'
  | 'stats'
  | 'countries'
  | 'worldmap'
  | 'travels'
  | 'publishedTravels'
  | 'draftTravels'
  | 'favorites'
  | 'history'
  | 'subscribers'
  | 'subscriptions';

interface ProfileTabsProps {
  activeTab: ProfileTabKey;
  onChangeTab: (key: ProfileTabKey) => void;
  /**
   * Значение бейджа вкладки. `null` — счётчик недоступен (его запрос упал):
   * бейдж показывает «—», потому что исчезнувшая цифра неотличима от честного
   * нуля (#1865). `undefined`/отсутствие ключа — бейджа нет вовсе.
   */
  counts?: Partial<Record<ProfileTabKey, number | null | undefined>>;
  /** Какие табы показывать и в каком порядке. По умолчанию — все четыре. */
  tabKeys?: ProfileTabKey[];
  webTabIdPrefix?: string;
  /**
   * Desktop: вкладка шириной по содержимому, ряд прижат влево. По умолчанию
   * вкладки тянутся сеткой (`desktopTabFlex`) — так держит ряд своя шапка с
   * десятком вкладок; у чужого профиля их две, и растянутые на полэкрана
   * пилюли читались как пустые полосы.
   */
  fitContent?: boolean;
}

// Прочерк, а не «0»: пользователь должен видеть, что цифры нет, а не верить
// выдуманному нулю.
const UNAVAILABLE_COUNT_BADGE = '\u2014';

const TAB_ICONS: Record<ProfileTabKey, React.ComponentProps<typeof Feather>['name']> = {
  overview: 'grid',
  stats: 'bar-chart-2',
  countries: 'flag',
  worldmap: 'globe',
  travels: 'map',
  publishedTravels: 'check-circle',
  draftTravels: 'edit-3',
  favorites: 'heart',
  history: 'clock',
  subscribers: 'users',
  subscriptions: 'user-check',
};

export function ProfileTabs({ activeTab, onChangeTab, counts, tabKeys, webTabIdPrefix, fitContent = false }: ProfileTabsProps) {
  const colors = useThemedColors();
  // Оба потребителя (своя и чужая шапка профиля) монтируются после гидратации:
  // `clientOnly` снимает нулевой кадр с desktop-вкладками перед телефонными (#2174).
  const { width, isPhone, isLargePhone } = useResponsive({ clientOnly: true });
  const isMobile = isPhoneLayout({ width, isPhone, isLargePhone });

  const styles = useMemo(
    () =>
      StyleSheet.create({
        wrapper: {
          backgroundColor: colors.background,
          paddingTop: DESIGN_TOKENS.spacing.xs,
          paddingBottom: DESIGN_TOKENS.spacing.sm,
          borderBottomWidth: StyleSheet.hairlineWidth,
          borderBottomColor: colors.borderLight,
        },
        tabRow: {
          flexDirection: 'row',
          alignItems: 'center',
          gap: DESIGN_TOKENS.spacing.xs,
          paddingHorizontal: DESIGN_TOKENS.spacing.md,
        },
        desktopTabRow: {
          flexWrap: 'wrap',
          rowGap: DESIGN_TOKENS.spacing.xs,
        },
        mobileTabRow: {
          gap: DESIGN_TOKENS.spacing.xxs,
          paddingHorizontal: DESIGN_TOKENS.spacing.xs,
        },
        compactMobileTabRow: {
          flexDirection: 'row',
          alignItems: 'center',
          gap: DESIGN_TOKENS.spacing.xxs,
          paddingHorizontal: DESIGN_TOKENS.spacing.xs,
        },
        tab: {
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 5,
          paddingVertical: 7,
          paddingHorizontal: 12,
          borderRadius: DESIGN_TOKENS.radii.pill,
          borderWidth: 1,
          borderColor: 'transparent',
          backgroundColor: 'transparent',
          ...Platform.select({
            web: { cursor: 'pointer' } as object,
            default: {},
          }),
        },
        mobileTab: {
          minHeight: 44,
          gap: 4,
          paddingVertical: DESIGN_TOKENS.spacing.xs,
          paddingHorizontal: DESIGN_TOKENS.spacing.xs,
        },
        compactMobileTab: {
          flex: 1,
          minWidth: 0,
          paddingHorizontal: 6,
        },
        desktopTabFlex: {
          flexBasis: 160,
          flexGrow: 1,
          flexShrink: 1,
          minWidth: 160,
        },
        activeTab: {
          backgroundColor: colors.primarySoft,
          borderColor: colors.primary,
        },
        tabText: {
          fontSize: DESIGN_TOKENS.typography.sizes.sm,
          fontWeight: DESIGN_TOKENS.typography.weights.semibold as '600',
          color: colors.textMuted,
          minWidth: 0,
          flexShrink: 1,
          textAlign: 'center',
          ...Platform.select({
            web: { whiteSpace: 'nowrap' } as object,
            default: {},
          }),
        },
        mobileTabText: {
          fontSize: 13,
          lineHeight: 16,
        },
        tabIcon: {
          flexShrink: 0,
        },
        activeTabText: {
          color: colors.primaryText,
          fontWeight: DESIGN_TOKENS.typography.weights.bold as '700',
        },
        countBadge: {
          minWidth: 18,
          paddingHorizontal: 5,
          paddingVertical: 1,
          borderRadius: DESIGN_TOKENS.radii.pill,
          backgroundColor: colors.borderLight,
          alignItems: 'center',
          justifyContent: 'center',
          flexShrink: 0,
        },
        activeCountBadge: {
          backgroundColor: colors.primary,
        },
        countText: {
          fontSize: 11,
          fontWeight: DESIGN_TOKENS.typography.weights.bold as '700',
          color: colors.textMuted,
          lineHeight: 14,
        },
        activeCountText: {
          color: colors.textOnPrimary,
        },
      }),
    [colors]
  );

  const allTabs: Array<{ key: ProfileTabKey; label: string; a11yLabel: string; hint: string }> = [
    { key: 'travels', label: i18nT('profile:components.profile.ProfileTabs.marshruty_6faa8208'), a11yLabel: i18nT('profile:components.profile.ProfileTabs.moi_marshruty_13d9bcc9'), hint: i18nT('profile:components.profile.ProfileTabs.pokazat_vse_vashi_puteshestviya_d18d90e6') },
    { key: 'publishedTravels', label: i18nT('profile:components.profile.ProfileTabs.opubl_8960af68'), a11yLabel: i18nT('profile:components.profile.ProfileTabs.opublikovannye_marshruty_04ba1d94'), hint: i18nT('profile:components.profile.ProfileTabs.pokazat_opublikovannye_puteshestviya_8b7eda79') },
    { key: 'draftTravels', label: i18nT('profile:components.profile.ProfileTabs.chernoviki_5cd596df'), a11yLabel: i18nT('profile:components.profile.ProfileTabs.chernoviki_marshrutov_7818add1'), hint: i18nT('profile:components.profile.ProfileTabs.pokazat_sohranennye_chernoviki_puteshestviy_b5b0208a') },
    { key: 'subscribers', label: i18nT('profile:components.profile.ProfileTabs.podpischiki_c3060a7c'), a11yLabel: i18nT('profile:components.profile.ProfileTabs.podpischiki_c3060a7c'), hint: i18nT('profile:components.profile.ProfileTabs.otkryt_spisok_podpischikov_ecd34c45') },
    { key: 'subscriptions', label: i18nT('profile:components.profile.ProfileTabs.podpiski_35c76252'), a11yLabel: i18nT('profile:components.profile.ProfileTabs.podpiski_35c76252'), hint: i18nT('profile:components.profile.ProfileTabs.otkryt_spisok_podpisok_30153619') },
    {
      key: 'overview',
      label: i18nT('profile:components.profile.ProfileTabs.uroven_c4e1223e'),
      a11yLabel: i18nT('profile:components.profile.ProfileTabs.uroven_znachki_i_dostizheniya_cab1dee4'),
      hint: i18nT('profile:components.profile.ProfileTabs.pokazat_vash_uroven_znachki_i_dostizheniya_99816bce'),
    },
    { key: 'stats', label: i18nT('profile:components.profile.ProfileTabs.statistika_4d6e2616'), a11yLabel: i18nT('profile:components.profile.ProfileTabs.statistika_profilya_760237b0'), hint: i18nT('profile:components.profile.ProfileTabs.vovlechennost_marshrutov_i_lichnye_statusy_34ed19ae') },
    { key: 'countries', label: i18nT('profile:components.profile.ProfileTabs.strany_20c33f2d'), a11yLabel: i18nT('profile:components.profile.ProfileTabs.strany_profilya_5649ce1c'), hint: i18nT('profile:components.profile.ProfileTabs.pokazat_strany_gde_vy_uzhe_byli_i_ostavshies_b420fd51') },
    { key: 'worldmap', label: i18nT('profile:components.profile.ProfileTabs.karta_f1f34fd3'), a11yLabel: i18nT('profile:components.profile.ProfileTabs.karta_mira_60a7fda8'), hint: i18nT('profile:components.profile.ProfileTabs.karta_poseschennyh_stran_serym_ne_posescheno_443680c5') },
    { key: 'favorites', label: i18nT('profile:components.profile.ProfileTabs.hochu_poehat_6d285e47'), a11yLabel: i18nT('profile:components.profile.ProfileTabs.hochu_poehat_6d285e47'), hint: i18nT('profile:components.profile.ProfileTabs.pokazat_marshruty_kuda_vy_hotite_poehat_874bb3dd') },
    { key: 'history', label: i18nT('profile:components.profile.ProfileTabs.istoriya_6b1e228d'), a11yLabel: i18nT('profile:components.profile.ProfileTabs.nedavno_smotrel_8ae72b41'), hint: i18nT('profile:components.profile.ProfileTabs.pokazat_istoriyu_prosmotrov_c5066c06') },
  ];

  const tabs = tabKeys
    ? tabKeys
        .map((key) => allTabs.find((tab) => tab.key === key))
        .filter((tab): tab is (typeof allTabs)[number] => tab != null)
    : allTabs;
  const useCompactMobileRow = isMobile && tabs.length <= 3;
  const scrollRef = useRef<ScrollViewInstance>(null);
  const scrollViewportWidthRef = useRef(0);
  const tabLayoutsRef = useRef(new Map<ProfileTabKey, { x: number; width: number }>());

  const scrollActiveTabIntoView = useCallback(
    (animated: boolean) => {
      if (!isMobile || useCompactMobileRow) return;
      const layout = tabLayoutsRef.current.get(activeTab);
      const viewportWidth = scrollViewportWidthRef.current;
      if (!layout || viewportWidth <= 0) return;

      scrollRef.current?.scrollTo({
        x: Math.max(0, layout.x + layout.width / 2 - viewportWidth / 2),
        animated,
      });
    },
    [activeTab, isMobile, useCompactMobileRow]
  );

  useEffect(() => {
    scrollActiveTabIntoView(true);
  }, [scrollActiveTabIntoView]);

  const renderTab = (tab: (typeof allTabs)[number]) => {
    const isActive = activeTab === tab.key;
    const rawCount = counts?.[tab.key];
    const isCountUnavailable = rawCount === null;
    const count = typeof rawCount === 'number' ? rawCount : 0;
    const hasBadge = isCountUnavailable || count > 0;
    const badgeText = isCountUnavailable
      ? UNAVAILABLE_COUNT_BADGE
      : count > 999
        ? '999+'
        : String(count);
    const a11yLabel = isCountUnavailable
      ? `${tab.a11yLabel}: ${i18nT('sharedStatic:profileTabs.countUnavailable')}`
      : count > 0
        ? `${tab.a11yLabel}: ${count}`
        : tab.a11yLabel;

    return (
      <Pressable
        key={tab.key}
        style={[
          styles.tab,
          isMobile && styles.mobileTab,
          useCompactMobileRow && styles.compactMobileTab,
          !isMobile && !fitContent && styles.desktopTabFlex,
          isActive && styles.activeTab,
          globalFocusStyles.focusable,
        ]}
        onPress={() => onChangeTab(tab.key)}
        {...getTabA11yProps(isActive)}
        {...(webTabIdPrefix && Platform.OS === 'web' ? {
          nativeID: `${webTabIdPrefix}-tab-${tab.key}`,
          'aria-controls': `${webTabIdPrefix}-panel-${tab.key}`,
          tabIndex: isActive ? 0 : -1,
          onKeyDown: ((event: React.KeyboardEvent<HTMLElement>) => {
            const index = tabs.findIndex(({ key }) => key === tab.key);
            const nextIndex = event.key === 'Home' ? 0
              : event.key === 'End' ? tabs.length - 1
              : event.key === 'ArrowRight' ? (index + 1) % tabs.length
              : event.key === 'ArrowLeft' ? (index + tabs.length - 1) % tabs.length
              : -1;
            if (event.target !== event.currentTarget || nextIndex < 0) return;
            event.preventDefault();
            const next = tabs[nextIndex].key;
            event.currentTarget.ownerDocument.getElementById(`${webTabIdPrefix}-tab-${next}`)?.focus();
            onChangeTab(next);
          }) as unknown as NonNullable<PressableProps['onKeyDown']>,
        } : {})}
        accessibilityLabel={a11yLabel}
        accessibilityHint={tab.hint}
        onLayout={(event) => {
          tabLayoutsRef.current.set(tab.key, event.nativeEvent.layout);
          if (isActive) scrollActiveTabIntoView(false);
        }}
      >
        <Feather
          name={TAB_ICONS[tab.key]}
          size={15}
          color={isActive ? colors.primary : colors.textMuted}
          style={styles.tabIcon}
        />
        <Text
          style={[styles.tabText, isMobile && styles.mobileTabText, isActive && styles.activeTabText]}
          numberOfLines={1}
        >
          {tab.label}
        </Text>
        {hasBadge ? (
          <View style={[styles.countBadge, isActive && styles.activeCountBadge]}>
            <Text style={[styles.countText, isActive && styles.activeCountText]}>
              {badgeText}
            </Text>
          </View>
        ) : null}
      </Pressable>
    );
  };

  return (
    <View style={styles.wrapper} {...getTabListA11yProps()}>
      {isMobile ? (
        useCompactMobileRow ? (
          <View style={styles.compactMobileTabRow}>{tabs.map(renderTab)}</View>
        ) : (
          <EdgeFadeScrollRow
            ref={scrollRef}
            fadeColor={colors.background}
            contentContainerStyle={[styles.tabRow, styles.mobileTabRow]}
            contentKey={tabs.length}
            onLayout={(event) => {
              scrollViewportWidthRef.current = event.nativeEvent.layout.width;
              scrollActiveTabIntoView(false);
            }}
          >
            {tabs.map(renderTab)}
          </EdgeFadeScrollRow>
        )
      ) : (
        <View style={[styles.tabRow, styles.desktopTabRow]}>{tabs.map(renderTab)}</View>
      )}
    </View>
  );
}
