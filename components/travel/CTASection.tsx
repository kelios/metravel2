/**
 * Компонент CTA секции - призывы к действию
 * Побуждает пользователей к ключевым действиям: добавить в избранное, подписаться, создать путешествие
 */

import React, { useCallback, useMemo } from 'react';
import { View, Text, StyleSheet, Platform, useWindowDimensions } from 'react-native';
import { useRouter } from 'expo-router';
import Feather from '@expo/vector-icons/Feather';
import type { Travel } from '@/types/types';
import { useFavoriteToggle } from '@/hooks/useFavoriteToggle';
import TravelStatusButton from '@/components/travel/TravelStatusButton';
import { useAuth } from '@/context/AuthContext';
import { METRICS } from '@/constants/layout';
import { DESIGN_TOKENS } from '@/constants/designSystem';
import { useThemedColors } from '@/hooks/useTheme';
import Button from '@/components/ui/Button';
import ButtonGroup from '@/components/ui/ButtonGroup';
import AskAssistantButton from '@/components/assistant/AskAssistantButton';
import { useRequireAuth } from '@/hooks/useRequireAuth';
import { usePlanTripFromSource } from '@/hooks/usePlanTripFromSource';
import { armGuestTravelSync } from '@/utils/guestTravelFavorites'
import { buildArticleSaveAuthChoiceHref, buildExplicitLoginHref } from '@/utils/authNavigation';
import { buildTripPlanCreateHref } from '@/utils/tripPlanLinks';
import { translate as i18nT } from '@/i18n'
import { buildTravelPath } from '@/utils/travelSeo'
import { JOURNAL_FONT_FAMILY } from '@/components/travel/details/TravelDetailsStyleFragments'

interface CTASectionProps {
  travel: Travel;
  onFavoriteToggle?: () => void;
  surface?: 'card' | 'plain';
}

function CTASection({ travel, onFavoriteToggle, surface = 'card' }: CTASectionProps) {
  const router = useRouter();
  const colors = useThemedColors();
  const { width } = useWindowDimensions();
  const isMobile = width < METRICS.breakpoints.tablet;
  const { isAuthenticated } = useAuth();
  const { requireAuth } = useRequireAuth({ intent: 'create-travel' });
  const { toggle, isFavorite: checkIsFavorite } = useFavoriteToggle({ id: travel.id, type: 'travel' });

  // Проверяем, в избранном ли путешествие
  const isFavorite = checkIsFavorite(travel.id, 'travel');

  const handleFavorite = useCallback(async () => {
    const outcome = await toggle({
      id: travel.id,
      type: 'travel',
      title: travel.name,
      imageUrl: travel.travel_image_thumb_url,
      url: buildTravelPath(travel) ?? '',
      country: (travel as any).countryName,
      source: 'travel_cta_section',
    });
    if (outcome === 'success') onFavoriteToggle?.();
  }, [travel, toggle, onFavoriteToggle]);

  // Одно действие со страницей ассистента (#3295): гость — на вход, вошедший — в форму новой поездки.
  const { planTrip, plannerImpression } = usePlanTripFromSource('travel', String(travel.id));
  const handlePlanTripFromRoute = useCallback(() => {
    planTrip(buildTripPlanCreateHref(travel));
  }, [planTrip, travel]);

  const handleCreateTravel = useCallback(() => {
    if (!isAuthenticated) {
      requireAuth();
      return;
    }
    router.push('/travel/new');
  }, [isAuthenticated, requireAuth, router]);

  const styles = useMemo(() => StyleSheet.create({
    container: {
      width: '100%',
      backgroundColor: colors.surface,
      borderRadius: DESIGN_TOKENS.radii.sm,
      padding: isMobile ? DESIGN_TOKENS.spacing.lg : DESIGN_TOKENS.spacing.xl,
      borderWidth: 1,
      borderColor: colors.borderStrong,
      borderStyle: 'solid',
      ...(Platform.OS === 'web'
        ? ({
            boxShadow: `0 3px 0 ${colors.brandSoft}`,
          } as any)
        : {}),
    },
    containerMobile: {
      padding: DESIGN_TOKENS.spacing.md,
    },
    containerPlain: {
      padding: 0,
      borderWidth: 0,
      borderColor: 'transparent',
      backgroundColor: 'transparent',
    },
    content: {
      gap: DESIGN_TOKENS.spacing.md,
    },
    textSection: {
      marginBottom: isMobile ? DESIGN_TOKENS.spacing.xs : 2,
    },
    title: {
      fontSize: 18,
      fontWeight: '700',
      color: colors.text,
      marginBottom: DESIGN_TOKENS.spacing.xs,
      letterSpacing: 0,
      // Serif — только desktop web; mobile web = системный sans, как на устройстве.
      ...(Platform.OS === 'web' && !isMobile
        ? ({
            fontFamily: JOURNAL_FONT_FAMILY,
            fontStyle: 'italic',
          } as any)
        : {}),
    },
    titleMobile: {
      fontSize: 17,
    },
    subtitle: {
      fontSize: 14,
      color: colors.textSecondary,
      lineHeight: 20,
    },
    subtitleMobile: {
      fontSize: 13,
      lineHeight: 18,
    },
    buttonBase: {
      borderRadius: DESIGN_TOKENS.radii.pill,
    },
    planButton: {
      justifyContent: 'center',
    },
    outlineButtonLabel: {
      color: colors.primaryText,
    },
  }), [colors, isMobile]);


  // Не показываем если пользователь не авторизован (или показываем с призывом зарегистрироваться)
  if (!isAuthenticated) {
    return (
      <View
        style={[
          styles.container,
          surface === 'plain' && styles.containerPlain,
          isMobile && surface !== 'plain' && styles.containerMobile,
        ]}
      >
        <View style={styles.content}>
          <View style={styles.textSection}>
            <Text style={[styles.title, isMobile && styles.titleMobile]}>
              {Platform.OS === 'web'
                ? i18nT('travel:components.travel.CTASection.deystviya_s_marshrutom_29141fd4')
                : i18nT('travel:components.travel.CTASection.hotite_sohranit_eto_puteshestvie_167594b1')}</Text>
            <Text style={[styles.subtitle, isMobile && styles.subtitleMobile]}>
              {Platform.OS === 'web'
                ? i18nT('travel:components.travel.FavoriteButton.voydite_chtoby_sinhronizirovat_hochu_poehat_f0f4f24d')
                : i18nT('travel:components.travel.CTASection.voydite_ili_zaregistriruytes_chtoby_dobavlya_d198a0d4')}</Text>
          </View>
          <ButtonGroup>
            {/* #2897: ассистент не требует входа — гостю кнопка тоже нужна (под флагом). */}
            <AskAssistantButton source={{ type: 'travel', id: Number(travel.id) }} style={styles.buttonBase} />
            <Button
              label={i18nT('travel:components.travel.CTASection.voyti_registratsiya_6e7ee291')}
              onPress={() => {
                if (Platform.OS === 'web') armGuestTravelSync()
                const articlePath = buildTravelPath(travel) ?? '/'
                const auth = {
                  intent: Platform.OS === 'web' ? 'favorite' : 'create-travel',
                  fallbackRedirect: articlePath,
                }
                router.push((buildArticleSaveAuthChoiceHref(auth) ?? buildExplicitLoginHref(auth)) as never)
              }}
              variant="primary"
              style={styles.buttonBase}
              accessibilityLabel={i18nT('travel:components.travel.CTASection.voyti_ili_zaregistrirovatsya_otkroetsya_ekra_8e9d3bcd')}
              testID="travel-guest-route-auth"
            />
          </ButtonGroup>
        </View>
      </View>
    );
  }

  return (
    <View
      style={[
        styles.container,
        surface === 'plain' && styles.containerPlain,
        isMobile && surface !== 'plain' && styles.containerMobile,
      ]}
    >
      <View style={styles.content}>
        <View style={styles.textSection}>
          <Text style={[styles.title, isMobile && styles.titleMobile]}>
            {i18nT('travel:components.travel.CTASection.deystviya_s_marshrutom_29141fd4')}</Text>
          <Text style={[styles.subtitle, isMobile && styles.subtitleMobile]}>
            {i18nT('travel:components.travel.CTASection.organizuyte_poezdku_po_etomu_marshrutu_dobav_0521974b')}</Text>
        </View>

        {/* Две группы, а не одна: `TravelStatusButton` и `AskAssistantButton` — обёртки без
            `label`, группа не знает их самого длинного слова, и втроём в ряду оно рвалось бы. */}
        <ButtonGroup>
          {/* Кнопка "Добавить в план / Мой календарь" */}
          <TravelStatusButton
            travelId={travel.id}
            travelTitle={travel.name}
            travelUrl={buildTravelPath(travel) ?? ''}
            travelImageUrl={travel.travel_image_thumb_url}
            travelCountry={(travel as any).countryName}
            travelYear={travel.year}
            travelMonthName={travel.monthName}
            style={styles.planButton}
          />
          <Button
            label={isFavorite ? i18nT('travel:components.travel.CTASection.v_hochu_poehat_dd8f7eaf') : i18nT('travel:components.travel.CTASection.hochu_poehat_8624541b')}
            onPress={handleFavorite}
            variant="outline"
            icon={<Feather name="heart" size={16} color={colors.primaryDark} />}
            style={styles.buttonBase}
            labelStyle={styles.outlineButtonLabel}
            accessibilityLabel={isFavorite ? i18nT('travel:components.travel.CTASection.udalit_iz_hochu_poehat_8ca67aa0') : i18nT('travel:components.travel.CTASection.dobavit_v_hochu_poehat_1482c944')}
          />
        </ButtonGroup>

        <ButtonGroup>
          {/* #2897: «Спросить про этот маршрут» — контекстный вход в ассистента (только под флагом). */}
          <AskAssistantButton source={{ type: 'travel', id: Number(travel.id) }} style={styles.buttonBase} />
          <Button
            label={i18nT('travel:components.travel.CTASection.sozdat_avtorskiy_marshrut_94ab9f46')}
            icon={<Feather name="plus-circle" size={16} color={colors.primaryDark} />}
            onPress={handleCreateTravel}
            variant="outline"
            style={styles.buttonBase}
            labelStyle={styles.outlineButtonLabel}
            accessibilityLabel={i18nT('travel:components.travel.CTASection.sozdat_avtorskiy_marshrut_otkroetsya_forma_s_8666f051')}
          />
          <Button
            label={i18nT('travel:components.travel.CTASection.organizovat_poezdku_po_marshrutu_e7d6c073')}
            icon={<Feather name="calendar" size={16} color={colors.textOnPrimary} />}
            onPress={handlePlanTripFromRoute}
            variant="primary"
            style={styles.buttonBase}
            accessibilityLabel={i18nT('travel:components.travel.CTASection.organizovat_poezdku_po_etomu_marshrutu_otkro_4447378e')}
            testID="travel-plan-trip-cta"
            ref={plannerImpression.ref}
          />
        </ButtonGroup>
      </View>
    </View>
  );
}

export default React.memo(CTASection);
