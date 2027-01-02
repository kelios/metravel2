import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { ActivityIndicator, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';

import TripCreateForm from '@/components/trips/planning/TripCreateForm';
import TripsPageSeo from '@/components/trips/TripsPageSeo';
import { useThemedColors, type ThemedColors } from '@/hooks/useTheme';
import { getAuthSessionGeneration, useAuthStore } from '@/stores/authStore';
import { getSessionWriteMark, subscribeSessionWriteMark } from '@/utils/authTokenStore';
import { getAuthTransitionRevision, isAuthTransitionBlocked, subscribeAuthTransition } from '@/utils/authTransition';
import { mapDraftStorage } from '@/utils/mapTripPlanDraftStorage';
import { buildExplicitLoginHref, buildRegistrationHref } from '@/utils/authNavigation';
import { webLinkPressProps } from '@/components/ui/webLinkPressProps';
import { useTripPlannerAnalytics } from '@/hooks/useTripPlannerAnalytics';
import { buildTripPlanPrefill } from '@/utils/tripPlanLinks';
import { clearTripPlanDraft, loadTripPlanDraft, TRIP_PLAN_DRAFT_SOURCE, TRIP_PLAN_MAP_DRAFT_SOURCE, type TripPlanDraft } from '@/utils/tripPlanDraft';
import { buildTripPlanPrefillFromDraft, buildTripPlanRoutePrefill, draftRoutePoints } from '@/utils/tripPlanDraftIntake';
import KeyboardFormScrollView from '@/components/ui/KeyboardFormScrollView';
import ScreenHeader from '@/components/ui/ScreenHeader';
import { useScreenHeader } from '@/components/layout/ScreenHeaderContext';
import { asBottomDimension, useScrollBottomPadding } from '@/components/layout/bottomChromeInset';
import { DESIGN_TOKENS } from '@/constants/designSystem';
import { translate as i18nT } from '@/i18n'
import { routeMetadata } from '@/utils/seoRoutes/routeMetadata'
import { getTripsRouteSeo } from '@/components/trips/TripsPageSeo'

const useCommittedLayoutEffect = Platform.OS === 'web' && typeof window === 'undefined' ? useEffect : useLayoutEffect;

// Article clicks reuse the router's existing async root instead of adding a
// journey-runtime root to the entry chunk's global loader metadata.
export { beginTripPlannerEntry } from '@/utils/tripPlannerAnalytics';

export default function CreateTripScreen() {
  return (
    <>
      <TripsPageSeo
        fallbackTitle="create"
      />
      <CreateTripScreenContent />
    </>
  );
}

function CreateTripScreenContent() {
  const colors = useThemedColors();
  const scrollBottomReserve = useScrollBottomPadding(DESIGN_TOKENS.spacing.xl);
  const styles = useMemo(() => createStyles(colors, scrollBottomReserve), [colors, scrollBottomReserve]);
  const router = useRouter();
  const params = useLocalSearchParams();
  const authReady = useAuthStore((s) => s.authReady);
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  // #3298: вход с черновиком плана ассистента — в адресе только идентификатор, сам план читается из
  // хранилища. Форма берёт начальные значения один раз, поэтому рисуется после чтения черновика.
  const draftSource = params.source === TRIP_PLAN_MAP_DRAFT_SOURCE ? TRIP_PLAN_MAP_DRAFT_SOURCE : TRIP_PLAN_DRAFT_SOURCE;
  const draftId = (params.source === TRIP_PLAN_DRAFT_SOURCE || params.source === TRIP_PLAN_MAP_DRAFT_SOURCE) && typeof params.draft === 'string' ? params.draft : '';
  const [legacyDraft, setDraft] = useState<TripPlanDraft | null | undefined>(draftId ? undefined : null);
  // Черновик вошедшего принимается только им самим, гостевой — всеми; читаем после восстановления сессии,
  // иначе свой черновик выглядел бы чужим и удалялся.
  const viewer = useAuthStore((s) => (s.isAuthenticated && s.userId ? s.userId : null));
  const isMapDraft = draftSource === TRIP_PLAN_MAP_DRAFT_SOURCE;
  const transitionRevision = useSyncExternalStore(subscribeAuthTransition, getAuthTransitionRevision, () => 0);
  const scopeGeneration = isMapDraft ? getAuthSessionGeneration() : 0;
  const reactiveSessionMark = useSyncExternalStore(subscribeSessionWriteMark, getSessionWriteMark, () => 0);
  const scopeMark = isMapDraft ? reactiveSessionMark : 0;
  const mapScope = useMemo(() => ({
    owner: viewer,
    current: () => {
      const now = useAuthStore.getState();
      return now.authReady && (now.isAuthenticated ? now.userId : null) === viewer &&
        getAuthSessionGeneration() === scopeGeneration && getSessionWriteMark() === scopeMark &&
        getAuthTransitionRevision() === transitionRevision && !isAuthTransitionBlocked();
    },
  }), [viewer, scopeGeneration, scopeMark, transitionRevision]);
  const intakeKey = JSON.stringify([draftId, viewer, scopeGeneration, scopeMark, transitionRevision]);
  const activeIntakeKey = useRef<string | null>(null);
  useCommittedLayoutEffect(() => {
    activeIntakeKey.current = intakeKey;
    return () => { if (activeIntakeKey.current === intakeKey) activeIntakeKey.current = null; };
  }, [intakeKey]);
  const operationScope = useMemo(() => ({ ...mapScope, current: () => activeIntakeKey.current === intakeKey && mapScope.current() }), [mapScope, intakeKey]);
  const [mapIntake, setMapIntake] = useState<{ key: string; result: Awaited<ReturnType<typeof mapDraftStorage.intake>> } | null>(null);
  const claiming = useRef(false);
  const [claimPending, setClaimPending] = useState(false);
  const mapResult = mapIntake?.key === intakeKey && mapScope.current() ? mapIntake.result : null;
  const draft = isMapDraft ? mapResult?.status === 'loaded' ? mapResult.draft : mapResult ? null : undefined : legacyDraft;

  useEffect(() => {
    if (!isMapDraft || !draftId || !viewer || !authReady || isAuthTransitionBlocked()) return undefined;
    let active = true;
    void mapDraftStorage.intake(draftId, operationScope).then(result => {
      if (active && operationScope.current()) setMapIntake({key: intakeKey, result});
    }).catch(() => {
      if (active && operationScope.current()) setMapIntake({key: intakeKey, result: {status: 'unavailable'}});
    });
    return () => { active = false; };
  }, [authReady, draftId, viewer, isMapDraft, intakeKey, operationScope]);

  // Legacy article/assistant draft intake is deliberately separate: map-only
  // session marks must not restart its existing one-shot storage behavior.
  useEffect(() => {
    if (isMapDraft) return undefined;
    let active = true;
    if (!draftId) { setDraft(null); return undefined; }
    setDraft(undefined);
    if (!authReady) return undefined;
    void loadTripPlanDraft(draftId, viewer).then((loaded) => { if (active) setDraft(loaded); });
    return () => { active = false; };
  }, [authReady, draftId, viewer, isMapDraft]);
  const claimMapDraft = async () => {
    if (claiming.current || activeIntakeKey.current !== intakeKey || !mapScope.current() || mapResult?.status !== 'claim') return;
    claiming.current = true;
    setClaimPending(true);
    try {
      const result = await mapDraftStorage.claim(draftId, operationScope);
      if (activeIntakeKey.current === intakeKey && mapScope.current()) setMapIntake({key: intakeKey, result});
    } catch {
      if (activeIntakeKey.current === intakeKey && mapScope.current()) setMapIntake({key: intakeKey, result: {status: 'unavailable'}});
    } finally { claiming.current = false; setClaimPending(false); }
  };
  const initialValues = useMemo(() => (draft ? buildTripPlanPrefillFromDraft(draft) : buildTripPlanPrefill(params)), [draft, params]);
  // Точки маршрута: черновик плана либо одна точка материала из параметров ссылки (#3416 п.1).
  const routeDraft = useMemo(() => (draft ? draftRoutePoints(draft.points) : buildTripPlanRoutePrefill(params)), [draft, params]);
  const formParams = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (key === 'planner_entry') continue;
    const first = Array.isArray(value) ? value[0] : value;
    if (typeof first === 'string') formParams.set(key, first);
  }
  const formHref = `/trips/plan/create${formParams.size ? `?${formParams.toString()}` : ''}`;
  const plannerEntryId = useTripPlannerAnalytics(formHref, authReady, isAuthenticated, draft !== undefined);
  const loginRedirect = formHref;
  const header = useScreenHeader({
    title: i18nT('trips:components.trips.planning.TripCreateForm.novaya_poezdka_1901be53'),
  });

  if (!authReady || (isMapDraft && isAuthTransitionBlocked()) || (isAuthenticated && draft === undefined && (!isMapDraft || (!!draftId && !!viewer)))) {
    return (
      <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
        <View style={[styles.inner, styles.state]}>
          <ActivityIndicator color={colors.primaryDark} testID="trip-create-auth-loading" />
        </View>
      </ScrollView>
    );
  }

  if (!isAuthenticated) {
    const authParams = { redirect: loginRedirect, intent: 'plan-trip' };
    const loginHref = buildExplicitLoginHref(authParams);
    const registrationHref = buildRegistrationHref(authParams);
    const navigateToAuth = (href: string) => {
      if (!isMapDraft || mapDraftStorage.arm(draftId, operationScope)) router.push(href as never);
      else router.replace('/map');
    };
    return (
      <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
        <View style={[styles.inner, styles.state]} testID="trip-create-auth-gate">
          <Text style={styles.h1}>{i18nT('trips:app.tabs.trips.plan.create.account_required_title')}</Text>
          <Text style={styles.lead}>{i18nT('trips:app.tabs.trips.plan.create.account_required_description')}</Text>
          <View style={styles.authLinks}>
            <Pressable
              accessibilityRole={isMapDraft ? "button" : "link"}
              {...(isMapDraft ? { onPress: () => navigateToAuth(loginHref) } : webLinkPressProps({ href: loginHref, navigate: () => navigateToAuth(loginHref) }))}
              style={styles.authLinkTarget}
              testID="trip-create-login-link"
            >
              <Text style={styles.authLinkText}>{i18nT('authStatic:authScreen.guest.signIn')}</Text>
            </Pressable>
            <Pressable
              accessibilityRole={isMapDraft ? "button" : "link"}
              {...(isMapDraft ? { onPress: () => navigateToAuth(registrationHref) } : webLinkPressProps({ href: registrationHref, navigate: () => navigateToAuth(registrationHref) }))}
              style={styles.authLinkTarget}
              testID="trip-create-registration-link"
            >
              <Text style={styles.authLinkText}>{i18nT('authStatic:authScreen.guest.createAccount')}</Text>
            </Pressable>
          </View>
        </View>
      </ScrollView>
    );
  }

  if (isMapDraft && mapResult?.status === 'claim') {
    return <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <View style={[styles.inner, styles.state]}>
        <Text style={styles.lead}>{i18nT('map:mapPlanDraft.claimHint')}</Text>
        <Pressable accessibilityRole="button" disabled={claimPending} testID="map-plan-draft-claim"
          onPress={() => void claimMapDraft()}>
          <Text style={styles.authLinkText}>{i18nT('map:mapPlanDraft.claim')}</Text>
        </Pressable>
      </View>
    </ScrollView>;
  }

  if (draftSource === TRIP_PLAN_MAP_DRAFT_SOURCE && (!draft || draft.id !== draftId || (draft.owner !== null && draft.owner !== viewer))) {
    return <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <View style={[styles.inner, styles.state]}>
        <Text style={styles.lead} testID="map-plan-draft-unavailable">{i18nT('map:mapPlanDraft.unavailable')}</Text>
        <Pressable accessibilityRole="button" onPress={() => router.replace('/map')}>
          <Text style={styles.authLinkText}>{i18nT('map:mapPlanDraft.returnMap')}</Text>
        </Pressable>
      </View>
    </ScrollView>;
  }

  return (
    <KeyboardFormScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <View style={styles.inner}>
        <ScreenHeader header={header} />
        <TripCreateForm
          key={isMapDraft ? intakeKey : undefined}
          plannerEntryId={plannerEntryId}
          initialValues={initialValues}
          routeDraft={routeDraft}
          onCreated={(trip, routeSaved) => {
            if (isMapDraft) {
              if (activeIntakeKey.current !== intakeKey || !mapScope.current()) return;
              void (async () => {
                if (routeSaved) await mapDraftStorage.clear(draftId, operationScope).catch(() => undefined);
                if (operationScope.current()) router.replace(`/trips/plan/${trip.id}`);
              })();
              return;
            }
            if (routeSaved) void clearTripPlanDraft(draftId);
            router.replace(`/trips/plan/${trip.id}`);
          }}
        />
      </View>
    </KeyboardFormScrollView>
  );
}

const createStyles = (colors: ThemedColors, scrollBottomReserve: number | string) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: colors.background },
    content: {
      paddingHorizontal: 16,
      paddingTop: 16,
      paddingBottom: asBottomDimension(scrollBottomReserve),
      alignItems: 'center',
    },
    inner: { width: '100%', maxWidth: 640, gap: 14 },
    state: { gap: 14 },
    h1: { fontSize: 26, fontWeight: '800', color: colors.text },
    lead: { fontSize: 15, color: colors.textSecondary, lineHeight: 21 },
    authLinks: { flexDirection: 'row', flexWrap: 'wrap', gap: DESIGN_TOKENS.spacing.md },
    authLinkTarget: { ...DESIGN_TOKENS.touchTarget, justifyContent: 'center' },
    authLinkText: { color: colors.primaryText, fontWeight: '700', textDecorationLine: 'underline' },
  });

// #2740: head статического HTML объявляет маршрут (Expo SDK 58 пишет его из
// generateMetadata, helmet в экспорт больше не попадает); строки те же, что у экрана
export function generateMetadata() {
  const seo = getTripsRouteSeo('create')
  return routeMetadata({
    title: seo.title,
    description: i18nT('seoStatic:root.default.description'),
    canonical: seo.canonicalPath,
    ogType: 'website',
  })
}
