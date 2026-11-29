import { renderLocalizedText } from '@/i18n/richText'
// components/trips/PublicTripDetail.tsx
// Деталь публичной поездки: обложка, описание, действие «Хочу поехать» (#412),
// панель организатора (#413) и раскрытие места встречи/чата только участнику с
// одобренной заявкой (FE-сторона BE-post-approval-reveal #410).
import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import Feather from '@expo/vector-icons/Feather';
import { useRouter } from 'expo-router';

import ImageCardMedia from '@/components/ui/ImageCardMedia';
import Button from '@/components/ui/Button';
import { webLinkPressProps } from '@/components/ui/webLinkPressProps';
import EmptyState from '@/components/ui/EmptyState';
import TripStatusBadge from '@/components/trips/TripStatusBadge';
import TripApplyForm from '@/components/trips/TripApplyForm';
import OrganizerApplicationsPanel from '@/components/trips/OrganizerApplicationsPanel';
import TripTelegramGroupCard from '@/components/trips/communication/TripTelegramGroupCard';
import ContentSafetyActions from '@/components/safety/ContentSafetyActions';
import { useContentSafetyActions } from '@/components/safety/useContentSafetyActions';
import { makeContentRef } from '@/types/contentSafety';
import { formatSeats, formatTripDates } from '@/components/trips/tripFormatting';
import { getTripFallbackCover } from '@/components/trips/planning/tripFallbackCover';
import { useIsScreenHeaderMobile, useScreenHeader } from '@/components/layout/ScreenHeaderContext';
import { SCREEN_HEADER_DESKTOP_PROPS } from '@/utils/webProps';
import { useMyTripApplications, usePublicTrip } from '@/hooks/usePublicTripsApi';
import { useActionConsent } from '@/hooks/useActionConsent';
import { CONSENT_TYPES } from '@/utils/actionConsent';
import { useAuthStore } from '@/stores/authStore';
import { useThemedColors, type ThemedColors } from '@/hooks/useTheme';
import { trackTripViewed } from '@/utils/tripAnalytics';
import { translate as i18nT } from '@/i18n'


interface Props {
  tripId: number;
}

function InfoChip({ icon, text }: { icon: keyof typeof Feather.glyphMap; text: string }) {
  const colors = useThemedColors();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
      <Feather name={icon} size={14} color={colors.textMuted} />
      <Text style={{ fontSize: 14, color: colors.textSecondary, fontWeight: '600' }}>
        {text}
      </Text>
    </View>
  );
}

function PublicTripDetail({ tripId }: Props) {
  const colors = useThemedColors();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const router = useRouter();
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const [justSubmitted, setJustSubmitted] = useState(false);
  const contactConsent = useActionConsent(CONSENT_TYPES.CONTACT_EXCHANGE);
  const { data: trip, isLoading, isError } = usePublicTrip(tripId);
  const myApplicationsQuery = useMyTripApplications();
  const headerMobile = useIsScreenHeaderMobile();
  const editLabel = i18nT('trips:app.tabs.trips.plan.id.redaktirovat_poezdku_535ddda6');
  const openPlanEditor = () => router.push(`/trips/plan/${tripId}?edit=1`);
  // #2133 (Apple 1.2): чужую поездку можно обжаловать и заблокировать организатора.
  // Телефон — пункты «⋯» строки экрана, desktop — «…» рядом с организатором.
  const safetyRef = useMemo(
    () => (trip && !trip.isOwner ? makeContentRef('trip', trip.id, trip.organizer.id) : null),
    [trip],
  );
  const safety = useContentSafetyActions({
    contentRef: safetyRef,
    authorName: trip?.organizer.name,
    testIDPrefix: 'trip-detail-safety',
  });
  // #2101: заголовок один раз — в строке экрана; организатору правка — иконкой там
  // же, на desktop — кнопка с подписью рядом с заголовком.
  useScreenHeader({
    title: trip?.title ?? i18nT('tripsStatic:seo.publicTripTitle'),
    primaryAction: trip?.isOwner
      ? { icon: 'edit-2', label: editLabel, onPress: openPlanEditor, testID: 'trip-detail-edit' }
      : undefined,
    overflow: safety.items.length ? safety.items : undefined,
  });

  useEffect(() => {
    if (trip) trackTripViewed(trip.id, trip.featured);
  }, [trip]);

  if (isLoading) {
    return (
      <View style={styles.center} testID="trip-detail-loading">
        <ActivityIndicator color={colors.primaryDark} />
      </View>
    );
  }
  if (isError || !trip) {
    return (
      <EmptyState
        density="full"
        variant="empty"
        icon="map"
        title={i18nT('trips:components.trips.PublicTripDetail.poezdka_ne_naydena_9fc200e6')}
        action={{
          label: i18nT('trips:components.trips.PublicTripDetail.k_katalogu_98d7586e'),
          onPress: () => router.push('/trips'),
        }}
        testID="trip-detail-not-found"
      />
    );
  }

  const myApplicationForTrip = myApplicationsQuery.data?.find(
    (application) => String(application.tripId) === String(trip.id),
  );
  const effectiveApplicationStatus =
    trip.myApplicationStatus ?? myApplicationForTrip?.status ?? null;
  const approved = effectiveApplicationStatus === 'approved';
  const revealed = approved || trip.isOwner;
  const hasRevealContent = revealed && (!!trip.meetingPoint || !!trip.contactNote);
  // Перед показом контактов/места встречи другого человека участник один раз
  // подтверждает ответственность («Понятно»). Организатору (свои данные) — не нужно.
  const needsContactAck =
    hasRevealContent && approved && !trip.isOwner && contactConsent.hydrated && !contactConsent.granted;
  const alreadyApplied =
    effectiveApplicationStatus != null && effectiveApplicationStatus !== 'cancelled';
  const isCheckingExistingApplication =
    isAuthenticated &&
    !trip.isOwner &&
    trip.status === 'open' &&
    trip.myApplicationStatus == null &&
    myApplicationsQuery.isLoading;
  const canApply = !trip.isOwner && trip.status === 'open' && !alreadyApplied;
  const coverUrl = typeof trip.coverUrl === 'string' ? trip.coverUrl.trim() : '';
  const fallbackCover = getTripFallbackCover({
    id: trip.id,
    startDate: trip.startDate,
    title: trip.title,
    transport: trip.tripType,
    region: trip.region,
  });
  const usesFallbackCover = coverUrl.length === 0;
  const displayCoverUrl = usesFallbackCover ? fallbackCover.uri : coverUrl;

  return (
    <View style={styles.wrap} testID={`trip-detail-${trip.id}`}>
      <View style={styles.hero}>
        <ImageCardMedia
          src={displayCoverUrl}
          alt={trip.title}
          height={240}
          fit="contain"
          blurBackground
          optimizeWeb={!usesFallbackCover}
          placeholderSrc={usesFallbackCover ? fallbackCover.uri : undefined}
          recyclingKey={usesFallbackCover ? fallbackCover.key : displayCoverUrl}
          showImmediately={usesFallbackCover}
          showLoadingIndicator={!usesFallbackCover}
          testID="trip-detail-cover"
        />
      </View>

      <View style={styles.headerRow}>
        {headerMobile ? null : (
          <Text style={styles.title} {...SCREEN_HEADER_DESKTOP_PROPS}>{trip.title}</Text>
        )}
        <TripStatusBadge kind="trip" status={trip.status} />
      </View>

      {trip.isOwner && !headerMobile ? (
        <View style={styles.ownerActions} {...SCREEN_HEADER_DESKTOP_PROPS}>
          <Button
            label={editLabel}
            variant="secondary"
            size="sm"
            onPress={openPlanEditor}
            icon={<Feather name="edit-2" size={15} color={colors.primaryDark} />}
            testID="trip-detail-edit"
          />
        </View>
      ) : null}

      <View style={styles.chips}>
        <InfoChip icon="map-pin" text={trip.region} />
        <InfoChip icon="calendar" text={formatTripDates(trip)} />
        <InfoChip icon="users" text={formatSeats(trip)} />
        {trip.tripType ? <InfoChip icon="tag" text={trip.tripType} /> : null}
      </View>

      <View style={styles.organizerRow}>
        <Pressable
          // #3511: на web `<a href>` на профиль организатора, обычный клик — SPA-переход.
          {...webLinkPressProps({
            href: `/user/${trip.organizer.id}`,
            navigate: () => router.push(`/user/${trip.organizer.id}`),
          })}
          style={styles.organizer}
          accessibilityRole="link"
        >
          <View style={styles.organizerAvatar}>
            <Feather name="user" size={16} color={colors.textMuted} />
          </View>
          <Text style={styles.organizerText}>
            {renderLocalizedText(i18nT('trips:components.trips.PublicTripDetail.organizator_468e6261'), { value1: <Text style={styles.organizerName}>{trip.organizer.name}</Text> })}</Text>
        </Pressable>
        {headerMobile ? null : (
          <ContentSafetyActions
            contentRef={safetyRef}
            authorName={trip.organizer.name}
            testIDPrefix="trip-detail-safety"
          />
        )}
      </View>
      {headerMobile ? safety.overlay : null}

      <Text style={styles.description}>{trip.description}</Text>

      {hasRevealContent ? (
        needsContactAck ? (
          <View style={styles.ackBox} testID="trip-contact-ack">
            <Text style={styles.revealTitle}>
              <Feather name="alert-triangle" size={14} color={colors.warning} /> {i18nT('trips:components.trips.PublicTripDetail.kontakty_uchastnika_d254c9c4')}</Text>
            <Text style={styles.revealText}>
              {i18nT('trips:components.trips.PublicTripDetail.dalshe_mesto_vstrechi_i_kontakty_drugogo_che_4078fd5c')}</Text>
            <Button
              label={i18nT('trips:components.trips.PublicTripDetail.ponyatno_5d11868c')}
              onPress={() => {
                void contactConsent.grant();
              }}
              testID="trip-contact-ack-confirm"
            />
          </View>
        ) : (
          <View style={styles.revealBox} testID="trip-reveal">
            <Text style={styles.revealTitle}>
              <Feather name="unlock" size={14} color={colors.success} /> {i18nT('trips:components.trips.PublicTripDetail.detali_dlya_uchastnikov_d5a9baa8')}</Text>
            {trip.meetingPoint ? (
              <Text style={styles.revealText}>{i18nT('trips:components.trips.PublicTripDetail.mesto_vstrechi_45944b40', { value1: trip.meetingPoint })}</Text>
            ) : null}
            {trip.contactNote ? (
              <Text style={styles.revealText}>{trip.contactNote}</Text>
            ) : null}
            <TripTelegramGroupCard tripId={trip.id} isOwner={false} />
          </View>
        )
      ) : !revealed ? (
        <View style={styles.lockedBox}>
          <Feather name="lock" size={14} color={colors.textMuted} />
          <Text style={styles.lockedText}>
            {i18nT('trips:components.trips.PublicTripDetail.mesto_vstrechi_chat_i_kontakty_otkroyutsya_p_cb9c3ae0')}</Text>
        </View>
      ) : null}

      {/* Организатор: управление заявками (#413) */}
      {trip.isOwner ? <OrganizerApplicationsPanel tripId={trip.id} /> : null}

      {/* Подтверждение только что отправленной заявки (#412) */}
      {justSubmitted ? (
        <View style={styles.revealBox} testID="trip-apply-confirmation">
          <Text style={styles.revealTitle}>{i18nT('trips:components.trips.PublicTripDetail.zayavka_otpravlena_9d83d86e')}</Text>
          <Text style={styles.revealText}>
            {i18nT('trips:components.trips.PublicTripDetail.organizator_poluchit_uvedomlenie_i_reshit_po_8532d51e')}</Text>
        </View>
      ) : null}

      {/* Участник: статус своей заявки или форма подачи (#412/#414) */}
      {!trip.isOwner && alreadyApplied && !justSubmitted ? (
        <View style={styles.statusBox}>
          <Text style={styles.statusLabel}>{i18nT('trips:components.trips.PublicTripDetail.vasha_zayavka_eaf5db3d')}</Text>
          <TripStatusBadge kind="application" status={effectiveApplicationStatus!} />
        </View>
      ) : null}

      {canApply && !justSubmitted ? (
        isCheckingExistingApplication ? (
          <View style={styles.applyBox} testID="trip-apply-status-loading">
            <ActivityIndicator color={colors.primaryDark} />
          </View>
        ) : isAuthenticated ? (
          <View style={styles.applyBox}>
            <TripApplyForm trip={trip} onSubmitted={() => setJustSubmitted(true)} />
          </View>
        ) : (
          <View style={styles.applyBox}>
            <Text style={styles.loginHint}>{i18nT('trips:components.trips.PublicTripDetail.voydite_chtoby_podat_zayavku_na_poezdku_844b77cd')}</Text>
            <Button label={i18nT('trips:components.trips.PublicTripDetail.voyti_523b960e')} onPress={() => router.push('/login')} fullWidth />
          </View>
        )
      ) : null}

      {!trip.isOwner && trip.status === 'full' && !alreadyApplied ? (
        <Text style={styles.statusText}>{i18nT('trips:components.trips.PublicTripDetail.mest_bolshe_net_zayavki_zakryty_a6624f05')}</Text>
      ) : null}
    </View>
  );
}

const createStyles = (colors: ThemedColors) =>
  StyleSheet.create({
    wrap: { gap: 14 },
    center: { paddingVertical: 48, alignItems: 'center', gap: 12 },
    statusText: { fontSize: 14, color: colors.textMuted, lineHeight: 20 },
    hero: {
      height: 240,
      borderRadius: 16,
      overflow: 'hidden',
      backgroundColor: colors.backgroundSecondary,
    },
    headerRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
    title: { flex: 1, fontSize: 24, fontWeight: '800', color: colors.text, lineHeight: 30 },
    ownerActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 14 },
    organizerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
    organizer: { flexDirection: 'row', alignItems: 'center', gap: 8, flexShrink: 1 },
    organizerAvatar: {
      width: 30,
      height: 30,
      borderRadius: 999,
      backgroundColor: colors.backgroundSecondary,
      alignItems: 'center',
      justifyContent: 'center',
    },
    organizerText: { fontSize: 14, color: colors.textSecondary },
    organizerName: { fontWeight: '700', color: colors.text },
    description: { fontSize: 15, lineHeight: 22, color: colors.text },
    revealBox: {
      gap: 4,
      padding: 14,
      borderRadius: 14,
      backgroundColor: colors.successLight,
    },
    ackBox: {
      gap: 10,
      padding: 14,
      borderRadius: 14,
      borderWidth: 1,
      borderColor: colors.warning,
      backgroundColor: colors.warningLight,
    },
    revealTitle: { fontSize: 15, fontWeight: '700', color: colors.text },
    revealText: { fontSize: 14, lineHeight: 20, color: colors.textSecondary },
    lockedBox: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      padding: 12,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surface,
    },
    lockedText: { flex: 1, fontSize: 13, lineHeight: 18, color: colors.textMuted },
    statusBox: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      padding: 12,
      borderRadius: 12,
      backgroundColor: colors.backgroundSecondary,
    },
    statusLabel: { fontSize: 14, fontWeight: '600', color: colors.text },
    applyBox: {
      gap: 10,
      padding: 16,
      borderRadius: 16,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surface,
    },
    loginHint: { fontSize: 14, color: colors.textSecondary },
  });

export default React.memo(PublicTripDetail);
