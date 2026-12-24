// components/trips/planning/TripInvitePanel.tsx
// Панель приглашения и шаринга запланированной поездки (Sprint 13 / блок D):
// мульти-выбор подписчиков для инвайта и шаринг ссылки на поездку. Только владелец.
import React, { useLayoutEffect, useSyncExternalStore, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import Feather from '@expo/vector-icons/Feather';

import Button from '@/components/ui/Button';
import ButtonGroup from '@/components/ui/ButtonGroup';
import type { PlannedTrip } from '@/api/plannedTrips';
import { normalizeProfileName, resolveProfileFullName, type UserProfileDto } from '@/api/user';
import { useInviteParticipants } from '@/hooks/usePlannedTripsApi';
import { useQueryOwner } from '@/hooks/useQueryOwner';
import { getCatalogMatchScopeKey, getNoCatalogMatchScope, subscribeCatalogMatchScope } from '@/utils/catalogMatchScope';
import { useCommittedSettingsOwnerScope } from '@/hooks/useCommittedSettingsOwnerScope';
import { useInviteSubscribers } from '@/hooks/useSubscriptionsData';
import { openExternalUrl } from '@/utils/externalLinks';
import { buildTripPlanUrl, buildTripTelegramShareUrl } from '@/utils/tripPlanLinks';
import { shareTripPlan } from '@/utils/shareTripPlan';
import { useThemedColors, type ThemedColors } from '@/hooks/useTheme';
import { translate as i18nT } from '@/i18n'
import { webAccessibilityProps, webViewKeyboardProps } from '@/utils/webProps';


interface Props {
  trip: PlannedTrip;
}

const subscriberUserId = (profile: UserProfileDto): number => profile.user ?? profile.id;

type InviteSubscriberProfile = UserProfileDto & {
  display_name?: string | null;
  full_name?: string | null;
  name?: string | null;
  username?: string | null;
  email?: string | null;
};

export const getTripInviteSubscriberName = (profile: InviteSubscriberProfile): string => {
  const firstLast = resolveProfileFullName(profile);
  const fallbackId = subscriberUserId(profile);
  const candidates = [
    profile.display_name,
    profile.full_name,
    profile.name,
    firstLast,
    profile.username,
    profile.email,
  ];
  const name = candidates
    .map((value) => normalizeProfileName(value))
    .find((value) => value.length > 0);

  return name || (fallbackId ? i18nT('trips:components.trips.planning.TripInvitePanel.polzovatel_value1_1a204f34', { value1: fallbackId }) : i18nT('trips:components.trips.planning.TripInvitePanel.polzovatel_2c7bb1ec'));
};

function TripInvitePanel({ trip }: Props) {
  const owner = useQueryOwner();
  const sessionKey = useSyncExternalStore(subscribeCatalogMatchScope, getCatalogMatchScopeKey, getNoCatalogMatchScope);
  // Planned-trip organizer.id is the canonical user id from mapUser; never
  // trust retained viewer-specific isOwner after account replacement.
  return trip.isOwner && owner !== null && sessionKey !== null && String(trip.organizer.id) === owner
    ? <OwnedTripInvitePanel key={JSON.stringify([trip.id, owner, sessionKey])} trip={trip} owner={owner} /> : null;
}

function OwnedTripInvitePanel({ trip, owner }: Props & { owner: string }) {
  const viewLease = useCommittedSettingsOwnerScope(owner, String(trip.id));
  const colors = useThemedColors();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { subscribers, subscribersLoading } = useInviteSubscribers(trip.isOwner);
  const invite = useInviteParticipants();

  const [selected, setSelected] = useState<number[]>([]);
  const [invitedCount, setInvitedCount] = useState<number | null>(null);
  const [inviteFailure, setInviteFailure] = useState<'failed' | 'forbidden' | 'partial' | null>(null);
  const pendingRef = useRef(false);
  const activeRef = useRef(true);
  useLayoutEffect(() => {
    activeRef.current = true;
    return () => { activeRef.current = false; };
  }, []);
  useLayoutEffect(() => { pendingRef.current = false; setSelected([]); setInvitedCount(null); setInviteFailure(null); }, [viewLease]);
  const [shareError, setShareError] = useState<string | null>(null);
  const [systemSharePending, setSystemSharePending] = useState(false);

  const selectedNames = useMemo(() => {
    if (!selected.length) return [];
    const byUserId = new Map(subscribers.map((profile) => [subscriberUserId(profile), profile]));
    return selected
      .map((userId) => byUserId.get(userId))
      .filter((profile): profile is UserProfileDto => Boolean(profile))
      .map((profile) => getTripInviteSubscriberName(profile));
  }, [selected, subscribers]);


  const tripUrl = buildTripPlanUrl(trip);
  const telegramShareUrl = buildTripTelegramShareUrl(trip);

  const toggle = (userId: number) => {
    if (!viewLease.getScope() || pendingRef.current || invite.isPending) return;
    setInvitedCount(null);
    setInviteFailure(null);
    setSelected((prev) =>
      prev.includes(userId) ? prev.filter((id) => id !== userId) : [...prev, userId],
    );
  };

  const handleInvite = () => {
    const scope = viewLease.getScope();
    if (!scope || !selected.length || pendingRef.current || invite.isPending) return;
    const requested = [...selected];
    pendingRef.current = true;
    setInviteFailure(null);
    setInvitedCount(null);
    invite.mutate(
      { tripId: trip.id, userIds: requested, scope },
      {
        onSuccess: (res) => {
          if (!activeRef.current || viewLease.getScope() !== scope) return;
          pendingRef.current = false;
          // The API acknowledges a count, not individual IDs. A partial reply
          // cannot identify which ones were accepted. Preserve the selection;
          // the backend's owner-only atomic get_or_create makes retry idempotent.
          if (res.invited !== requested.length) {
            setInviteFailure('partial');
            return;
          }
          setInvitedCount(res.invited);
          setSelected([]);
        },
        onError: (error) => {
          if (!activeRef.current || viewLease.getScope() !== scope) return;
          pendingRef.current = false;
          const status = (error as { status?: unknown } | null)?.status;
          setInviteFailure(status === 403 || status === 401 ? 'forbidden' : 'failed');
        },
      },
    );
  };

  const handleSystemShare = () => {
    setShareError(null);
    setSystemSharePending(true);
    void shareTripPlan(trip)
      .then((result) => {
        if (result === 'unavailable') {
          setShareError(i18nT('trips:components.trips.planning.TripInvitePanel.ne_udalos_otkryt_menyu_podelitsya_poprobuyte_c9afbc63'));
        }
      })
      .finally(() => setSystemSharePending(false));
  };

  const handleTelegramShare = () => {
    setShareError(null);
    if (!telegramShareUrl) {
      setShareError(i18nT('trips:components.trips.planning.TripInvitePanel.ne_udalos_sformirovat_ssylku_na_poezdku_346a937e'));
      return;
    }
    void (async () => {
      const opened = await openExternalUrl(telegramShareUrl);
      if (!opened) {
        setShareError(i18nT('trips:components.trips.planning.TripInvitePanel.ne_udalos_otkryt_telegram_ssylka_na_poezdku__e3ab9946'));
      }
    })();
  };

  return (
    <View style={styles.wrap} testID="trip-invite">
      <Text style={styles.heading}>{i18nT('trips:components.trips.planning.TripInvitePanel.priglasit_i_podelitsya_37d27121')}</Text>

      <Text style={styles.label}>{i18nT('trips:components.trips.planning.TripInvitePanel.podpischiki_092b892e')}</Text>
      {subscribersLoading ? (
        <ActivityIndicator color={colors.primaryDark} />
      ) : subscribers.length ? (
        <>
          <View style={styles.chips}>
            {subscribers.map((profile) => {
              const userId = subscriberUserId(profile);
              const active = selected.includes(userId);
              return (
                <Pressable
                  key={userId}
                  accessibilityRole="checkbox"
                  accessibilityLabel={getTripInviteSubscriberName(profile)}
                  accessibilityState={{ checked: active, disabled: invite.isPending }}
                  {...(Platform.OS === 'web' ? webAccessibilityProps({ 'aria-checked': active }) : {})}
                  {...webViewKeyboardProps({ onKeyDown: event => {
                    // RN Web Pressable activates role=checkbox on Enter, but not Space.
                    if (event.key !== ' ' && event.key !== 'Spacebar') return;
                    event.preventDefault();
                    if (!event.repeat) toggle(userId);
                  } })}
                  disabled={invite.isPending}
                  onPress={() => toggle(userId)}
                  style={[styles.chip, active && styles.chipActive]}
                  testID={`trip-invite-subscriber-${userId}`}
                >
                  <Text
                    style={[styles.chipText, active && styles.chipTextActive]}
                    numberOfLines={1}
                    ellipsizeMode="tail"
                  >
                    {getTripInviteSubscriberName(profile)}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          {selectedNames.length ? (
            <Text style={styles.selectedNames} numberOfLines={2} testID="trip-invite-selected-names">
              {i18nT('trips:components.trips.planning.TripInvitePanel.vybrano_6c0e58ad', { value1: selectedNames.join(', ') })}</Text>
          ) : null}
          {/* Одна кнопка в группе: тот же компактный размер и предел ширины, что у
              ряда «Поделиться» ниже, а не полоса во всю ширину панели. */}
          <ButtonGroup>
            <Button
              label={i18nT('trips:components.trips.planning.TripInvitePanel.priglasit_vybrannyh_value1_5a89baa2', { value1: selected.length })}
              onPress={handleInvite}
              loading={invite.isPending}
              disabled={invite.isPending || selected.length === 0}
              testID="trip-invite-submit"
            />
          </ButtonGroup>
          {inviteFailure ? (
            <Text style={styles.error} accessibilityRole="alert">
              {i18nT(inviteFailure === 'partial'
                ? 'trips:components.trips.planning.TripInvitePanel.partialFailure'
                : inviteFailure === 'forbidden'
                  ? 'trips:components.trips.planning.TripInvitePanel.inviteForbidden'
                  : 'trips:components.trips.planning.TripInvitePanel.inviteFailed')}
            </Text>
          ) : null}
          {invitedCount != null ? (
            <Text style={styles.success} accessibilityLiveRegion="polite">{i18nT('trips:components.trips.planning.TripInvitePanel.priglasheno_ddca88d3', { value1: invitedCount })}</Text>
          ) : null}
        </>
      ) : (
        <Text style={styles.hint}>
          {i18nT('trips:components.trips.planning.TripInvitePanel.u_vas_poka_net_podpischikov_podelites_ssylko_4eb3eb7e')}</Text>
      )}

      <Text style={styles.label}>{i18nT('trips:components.trips.planning.TripInvitePanel.podelitsya_8729d9db')}</Text>
      <ButtonGroup>
        <Button
          label={i18nT('trips:components.trips.planning.TripInvitePanel.podelitsya_v_telegram_83041b43')}
          onPress={handleTelegramShare}
          variant="outline"
          disabled={!telegramShareUrl}
          testID="trip-invite-share"
        />
        <Button
          label={i18nT('trips:components.trips.planning.TripInvitePanel.podelitsya_8729d9db')}
          onPress={handleSystemShare}
          loading={systemSharePending}
          disabled={systemSharePending || !tripUrl}
          icon={<Feather name="share-2" size={16} color={colors.textOnPrimary} />}
          testID="trip-invite-share-system"
        />
      </ButtonGroup>
      {shareError ? <Text style={styles.error}>{shareError}</Text> : null}
      <Text style={styles.url} selectable testID="trip-invite-url">
        {tripUrl}
      </Text>
    </View>
  );
}

const createStyles = (colors: ThemedColors) =>
  StyleSheet.create({
    wrap: { gap: 10 },
    heading: { fontSize: 18, fontWeight: '700', color: colors.text },
    label: { fontSize: 14, fontWeight: '600', color: colors.text, marginTop: 4 },
    hint: { fontSize: 13, color: colors.textMuted, lineHeight: 18 },
    chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    chip: {
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 999,
      paddingHorizontal: 12,
      paddingVertical: 8,
      backgroundColor: colors.surface,
      maxWidth: '100%',
      alignSelf: 'flex-start',
    },
    chipActive: {
      borderColor: colors.primary,
      backgroundColor: colors.surfaceMuted,
    },
    chipText: { fontSize: 13, color: colors.textSecondary, flexShrink: 1, maxWidth: '100%' },
    chipTextActive: { color: colors.primaryText, fontWeight: '600' },
    selectedNames: { fontSize: 13, color: colors.textMuted, lineHeight: 18 },
    success: { fontSize: 13, fontWeight: '600', color: colors.success },
    error: { color: colors.danger, fontSize: 13, fontWeight: '600' },
    url: { fontSize: 13, color: colors.textMuted },
  });

export default React.memo(TripInvitePanel);
