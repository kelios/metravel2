import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Platform, ScrollView, StyleSheet, Text, View, type PressableProps } from 'react-native';
import { useLocalSearchParams, usePathname, useRouter } from 'expo-router';
import { beginTripPlannerEntry } from '@/utils/tripPlannerAnalytics';
import { useAuthStore } from '@/stores/authStore';
import Feather from '@expo/vector-icons/Feather';

import MyApplicationsList from '@/components/trips/MyApplicationsList';
import MyCreatedTripsList from '@/components/trips/MyCreatedTripsList';
import TripNotificationsList from '@/components/trips/TripNotificationsList';
import { asBottomDimension, useScrollBottomPadding } from '@/components/layout/bottomChromeInset';
import ScreenHeader from '@/components/ui/ScreenHeader';
import { useIsScreenHeaderMobile, useScreenHeader } from '@/components/layout/ScreenHeaderContext';
import Chip from '@/components/ui/Chip';
import EmptyState from '@/components/ui/EmptyState';
import { buildExplicitLoginHref } from '@/utils/authNavigation';
import { useAuthedQuerySettled } from '@/hooks/useAuthedQuerySettled';
import { useMyPlannedTrips } from '@/hooks/usePlannedTripsApi';
import { useMyTripApplications, useTripNotifications } from '@/hooks/usePublicTripsApi';
import { useThemedColors, type ThemedColors } from '@/hooks/useTheme';
import { translate as i18nT } from '@/i18n'
import { getTabA11yProps, getTabListA11yProps } from '@/utils/a11yTabRoles';
import { readWebUrlQuery, replaceWebUrlQuery } from '@/utils/webUrlQuery';
import { SCREEN_HEADER_DESKTOP_PROPS } from '@/utils/webProps'


const DASHBOARD_SECTIONS = ['organized', 'participating', 'applications'] as const;
type DashboardSection = typeof DASHBOARD_SECTIONS[number];
const tabId = (section: DashboardSection) => `my-trips-tab-${section}`;
const panelId = (section: DashboardSection) => `my-trips-panel-${section}`;

function isMyTripsWeb() {
  return Platform.OS === 'web' && typeof window !== 'undefined'
    && window.location.pathname.replace(/\/$/, '') === '/trips/my';
}

function readMyTripsSection(values: readonly string[]): DashboardSection | undefined {
  return values.length === 1 ? DASHBOARD_SECTIONS.find((candidate) => candidate === values[0]) : undefined;
}

function myTripsLoginReturn() {
  const section = isMyTripsWeb() ? readMyTripsSection(readWebUrlQuery()?.getAll('tab') ?? []) : undefined;
  return section && section !== 'organized' ? `/trips/my?tab=${section}` : '/trips/my';
}

const SECTION_COPY: Record<DashboardSection, { title: string; description: string }> = {
  organized: {
    get title() { return i18nT('tripsStatic:components.trips.MyTripsDashboard.poezdki_kotorye_ya_organizuyu_8bb94e51') },
    get description() { return i18nT('tripsStatic:components.trips.MyTripsDashboard.marshrut_uchastniki_i_podgotovka_k_blizhaysh_8a1f5969') },
  },
  participating: {
    get title() { return i18nT('tripsStatic:components.trips.MyTripsDashboard.poezdki_v_kotoryh_ya_uchastvuyu_398e7f0a') },
    get description() { return i18nT('tripsStatic:components.trips.MyTripsDashboard.priglasheniya_i_poezdki_gde_organizatorom_vy_a2a8b685') },
  },
  applications: {
    get title() { return i18nT('tripsStatic:components.trips.MyTripsDashboard.moi_zayavki_27c7da8c') },
    get description() { return i18nT('tripsStatic:components.trips.MyTripsDashboard.statusy_zayavok_na_uchastie_v_publichnyh_poe_befaa1e9') },
  },
};

// Иконки сегментов видны с ширины планшета — через реестр `CHIP_LAYOUT`, верно с первого кадра (#2157).
const SEGMENT_ICON_SIZE = 16;

export default function MyTripsDashboard() {
  const colors = useThemedColors();
  const contentPaddingBottom = useScrollBottomPadding(32);
  const styles = useMemo(() => createStyles(colors, contentPaddingBottom), [colors, contentPaddingBottom]);
  const router = useRouter();
  const pathname = usePathname();
  const { tab: routerTab } = useLocalSearchParams<{ tab?: string | string[] }>();
  const routerTabKey = Array.isArray(routerTab) ? JSON.stringify(routerTab) : routerTab;
  const authReady = useAuthStore((state) => state.authReady);
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const [activeSection, setActiveSection] = useState<DashboardSection>('organized');
  const allowRouterSeed = useRef(true);
  useEffect(() => {
    if (!authReady || !isAuthenticated) {
      allowRouterSeed.current = true;
      return;
    }
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const sync = (allowSeed: boolean) => {
      if (!isMyTripsWeb()) return;
      const values = readWebUrlQuery()?.getAll('tab') ?? [];
      if (values.length > 0) {
        allowRouterSeed.current = false;
        const section = readMyTripsSection(values);
        setActiveSection(section ?? 'organized');
        if (!section || section === 'organized') replaceWebUrlQuery({ tab: null });
        return;
      }
      // Expo can publish return-route params before committing the address after login.
      const seedValues = routerTabKey?.startsWith('[') ? [] : routerTabKey ? [routerTabKey] : [];
      const seed = pathname === '/trips/my' && allowSeed && allowRouterSeed.current
        ? readMyTripsSection(seedValues) : undefined;
      setActiveSection(seed ?? 'organized');
    };
    const syncBrowser = () => {
      allowRouterSeed.current = false;
      sync(false);
    };
    sync(true);
    // Reconcile once after the SPA navigation has had a chance to write the URL.
    const frame = window.requestAnimationFrame(() => { if (readWebUrlQuery()?.has('tab')) sync(false); });
    window.addEventListener('popstate', syncBrowser);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener('popstate', syncBrowser);
    };
  }, [authReady, isAuthenticated, pathname, routerTabKey]);
  const selectSection = (section: DashboardSection) => {
    allowRouterSeed.current = false;
    setActiveSection(section);
    if (isMyTripsWeb()) replaceWebUrlQuery({ tab: section === 'organized' ? null : section });
  };
  const tabProps = (section: DashboardSection) => {
    const nativeID = tabId(section);
    if (Platform.OS !== 'web') return { nativeID };
    const selected = section === activeSection;
    const { accessibilityRole, 'aria-selected': ariaSelected } = getTabA11yProps(selected);
    const onKeyDown = (event: React.KeyboardEvent<HTMLElement>) => {
      if (event.target !== event.currentTarget || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      const index = DASHBOARD_SECTIONS.indexOf(section);
      const length = DASHBOARD_SECTIONS.length;
      const nextIndex = event.key === 'Home' ? 0 : event.key === 'End' ? length - 1
        : event.key === 'ArrowRight' ? (index + 1) % length
        : event.key === 'ArrowLeft' ? (index + length - 1) % length : -1;
      if (nextIndex < 0) return;
      event.preventDefault();
      const next = DASHBOARD_SECTIONS[nextIndex];
      event.currentTarget.ownerDocument.getElementById(tabId(next))?.focus();
      selectSection(next);
    };
    return {
      nativeID,
      webPressableProps: {
        accessibilityRole,
        'aria-selected': ariaSelected,
        'aria-pressed': undefined,
        'aria-controls': panelId(section),
        tabIndex: selected ? 0 : -1,
        onKeyDown: onKeyDown as unknown as NonNullable<PressableProps['onKeyDown']>,
      } satisfies NonNullable<React.ComponentProps<typeof Chip>['webPressableProps']>,
    };
  };
  const plannedTripsQuery = useMyPlannedTrips();
  const applicationsQuery = useMyTripApplications();
  const plannedTrips = plannedTripsQuery.data;
  const applications = applicationsQuery.data;
  // «Нет данных» ≠ «пусто»: пока авторизация поднимается, запросы выключены (#2114).
  const plannedTripsLoading = !useAuthedQuerySettled(plannedTripsQuery);
  const applicationsLoading = !useAuthedQuerySettled(applicationsQuery);
  // #2114: уведомления запрашиваются сразу при входе (тот же кэш, что у
  // TripNotificationsList), но блок монтируется только под устоявшимся списком —
  // иначе он стоит в первом экране над скелетоном, и реальные карточки сдвигают его.
  useTripNotifications();

  const organizedCount = plannedTrips?.filter((trip) => trip.isOwner).length;
  const participatingCount = plannedTrips?.filter((trip) => !trip.isOwner).length;
  const activeListSettled = activeSection === 'applications' ? !applicationsLoading : !plannedTripsLoading;
  const copy = SECTION_COPY[activeSection];
  const isHeaderMobile = useIsScreenHeaderMobile();

  // #2099: заголовок, пояснения и «организовать» объявляются один раз. На телефоне
  // это строка «←» (название, (i) с пояснением разделов, «+»), на desktop — прежние
  // H1, описание и кнопки в теле. Поиск по каталогу остаётся только на desktop.
  const header = useScreenHeader({
    title: i18nT('trips:components.trips.MyTripsDashboard.moi_poezdki_f50af8c2'),
    info: [
      i18nT('trips:components.trips.MyTripsDashboard.organizuyte_svoi_poezdki_otdelno_ot_uchastiy_20317735'),
      ...(Object.values(SECTION_COPY) as Array<{ title: string; description: string }>).map(
        (section) => `${section.title}. ${section.description}`,
      ),
    ],
    actions: isHeaderMobile
      ? undefined
      : [
          {
            icon: 'search',
            label: i18nT('trips:components.trips.MyTripsDashboard.nayti_poezdku_f3819be3'),
            onPress: () => router.push('/trips'),
            testID: 'my-trips-find-cta',
          },
        ],
    primaryAction: {
      icon: 'plus',
      label: i18nT('trips:components.trips.MyTripsDashboard.organizovat_poezdku_2332a286'),
      onPress: () => router.push(beginTripPlannerEntry('/trips/plan/create', useAuthStore.getState().isAuthenticated, 'navigation', useAuthStore.getState().authReady) as never),
      testID: 'my-trips-plan-cta',
    },
  });

  const panel = (
    <>
      {isHeaderMobile ? null : (
        <View style={styles.sectionHeader} {...SCREEN_HEADER_DESKTOP_PROPS}>
          <Text style={styles.sectionTitle}>{copy.title}</Text>
          <Text style={styles.sectionDescription}>{copy.description}</Text>
        </View>
      )}
      {activeSection === 'organized' ? <MyCreatedTripsList role="organized" /> : null}
      {activeSection === 'participating' ? <MyCreatedTripsList role="participating" /> : null}
      {activeSection === 'applications' ? <MyApplicationsList /> : null}
      {activeSection !== 'applications' && activeListSettled ? (
        <View style={styles.updates} testID="my-trips-updates">
          <View style={styles.updatesHeadingRow}>
            <Feather name="bell" size={18} color={colors.primaryDark} />
            <Text style={styles.updatesTitle}>{i18nT('trips:components.trips.MyTripsDashboard.obnovleniya_po_poezdkam_203ecc63')}</Text>
          </View>
          <TripNotificationsList />
        </View>
      ) : null}
    </>
  );

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <View style={styles.inner}>
        <ScreenHeader header={header} />

        {!authReady ? (
          <ActivityIndicator color={colors.primaryDark} testID="my-trips-auth-loading" />
        ) : !isAuthenticated ? (
          <EmptyState
            density="full"
            icon="lock"
            title={i18nT('trips:app.tabs.trips.plan.create.voydite_v_akkaunt_ec929ad4')}
            action={{
              label: i18nT('authStatic:authScreen.guest.signIn'),
              onPress: () => router.push(buildExplicitLoginHref({ redirect: myTripsLoginReturn(), intent: 'my-trips' }) as never),
              testID: 'my-trips-guest-login',
            }}
            secondaryAction={isHeaderMobile ? {
              label: i18nT('trips:components.trips.MyTripsDashboard.nayti_poezdku_f3819be3'),
              onPress: () => router.push('/trips'),
              testID: 'my-trips-find-cta',
            } : undefined}
            testID="my-trips-guest-gate"
          />
        ) : <>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.segments}
            testID="my-trips-segments"
            {...(Platform.OS === 'web' ? {
              ...getTabListA11yProps(),
              accessibilityLabel: i18nT('trips:components.trips.MyTripsDashboard.moi_poezdki_f50af8c2'),
            } : null)}
          >
            <Chip
              label={i18nT('trips:components.trips.MyTripsDashboard.organizuyu_5d9149a8')}
              count={organizedCount}
              countPending={plannedTripsLoading}
              selected={activeSection === 'organized'}
              onPress={() => selectSection('organized')}
              {...tabProps('organized')}
              icon={<Feather name="briefcase" size={SEGMENT_ICON_SIZE} color={colors.primaryDark} />}
              iconVisibility="fromTablet"
              iconSlotSize={SEGMENT_ICON_SIZE}
              testID="my-trips-segment-organized"
            />
            <Chip
              label={i18nT('trips:components.trips.MyTripsDashboard.uchastvuyu_37ab4611')}
              count={participatingCount}
              countPending={plannedTripsLoading}
              selected={activeSection === 'participating'}
              onPress={() => selectSection('participating')}
              {...tabProps('participating')}
              icon={<Feather name="users" size={SEGMENT_ICON_SIZE} color={colors.primaryDark} />}
              iconVisibility="fromTablet"
              iconSlotSize={SEGMENT_ICON_SIZE}
              testID="my-trips-segment-participating"
            />
            <Chip
              label={i18nT('trips:components.trips.MyTripsDashboard.zayavki_b21b670c')}
              count={applications?.length}
              countPending={applicationsLoading}
              selected={activeSection === 'applications'}
              onPress={() => selectSection('applications')}
              {...tabProps('applications')}
              icon={<Feather name="send" size={SEGMENT_ICON_SIZE} color={colors.primaryDark} />}
              iconVisibility="fromTablet"
              iconSlotSize={SEGMENT_ICON_SIZE}
              testID="my-trips-segment-applications"
            />
          </ScrollView>

          {Platform.OS === 'web' ? DASHBOARD_SECTIONS.map((section) => (
            <View
              key={section}
              role="tabpanel"
              nativeID={panelId(section)}
              aria-labelledby={tabId(section)}
              style={section === activeSection ? styles.panel : styles.hiddenPanel}
              tabIndex={section === activeSection ? 0 : -1}
              testID={panelId(section)}
            >
              {section === activeSection ? panel : null}
            </View>
          )) : panel}
        </>}
      </View>
    </ScrollView>
  );
}

const createStyles = (colors: ThemedColors, contentPaddingBottom: number | string) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: colors.background },
    content: { paddingHorizontal: 16, paddingTop: 16, paddingBottom: asBottomDimension(contentPaddingBottom), alignItems: 'center' },
    inner: { width: '100%', maxWidth: 1180, gap: 18 },
    segments: { gap: 8, paddingVertical: 2 },
    panel: { gap: 18 },
    hiddenPanel: { display: 'none' },
    sectionHeader: { gap: 4 },
    sectionTitle: { fontSize: 20, lineHeight: 26, fontWeight: '800', color: colors.text },
    sectionDescription: { fontSize: 14, lineHeight: 20, color: colors.textSecondary },
    updates: {
      gap: 10,
      borderTopWidth: 1,
      borderTopColor: colors.border,
      paddingTop: 16,
      marginTop: 2,
    },
    updatesHeadingRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    updatesTitle: { fontSize: 18, fontWeight: '800', color: colors.text },
  });
