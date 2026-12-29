/**
 * Toast notifications для страницы карты
 * Обеспечивает обратную связь пользователю при действиях на карте
 */

import { showToast } from './toast';
import { formatDistance, ROUTE_DISTANCE_FORMAT } from './distanceCalculator';
import { translate as i18nT } from '@/i18n'
import { formatInteger } from '@/i18n/format'

/**
 * Показать уведомление об успешном построении маршрута
 */
export function showRouteBuiltToast(distanceKm: number, durationMinutes: number): void {
  showToast({
    type: 'success',
    text1: i18nT('errors:utils.mapToasts.marshrut_postroen_7a2dcd0e'),
    // Единицу подставляет форматтер расстояния, поэтому в ключе её нет: тост
    // висит над той же панелью маршрута и обязан печатать то же число.
    text2: i18nT('errors:utils.mapToasts.routeBuiltSummary', {
      value1: formatDistance(distanceKm, ROUTE_DISTANCE_FORMAT),
      value2: formatInteger(durationMinutes),
    }),
    position: 'bottom',
    visibilityTime: 3000,
  });
}

/**
 * Показать уведомление об ошибке построения маршрута
 */
export function showRouteErrorToast(errorMessage?: string): void {
  showToast({
    type: 'error',
    text1: i18nT('errors:utils.mapToasts.ne_udalos_postroit_marshrut_a8416ccb'),
    text2: errorMessage || i18nT('map:utils.mapToasts.poprobuyte_izmenit_tochki_ili_transport_207bdb8d'),
    position: 'bottom',
    visibilityTime: 4000,
  });
}

/**
 * Показать уведомление об очистке маршрута
 */
export function showRouteClearedToast(): void {
  showToast({
    type: 'info',
    text1: i18nT('errors:utils.mapToasts.marshrut_ochischen_586f3d94'),
    text2: i18nT('errors:utils.mapToasts.tochki_starta_i_finisha_sbrosheny_25ebd532'),
    position: 'bottom',
    visibilityTime: 2000,
  });
}

/**
 * Показать уведомление об отказе/недоступности геолокации
 */
export function showGeolocationErrorToast(): void {
  showToast({
    type: 'error',
    text1: i18nT('errors:utils.mapToasts.ne_udalos_opredelit_mestopolozhenie_fdd81804'),
    text2: i18nT('errors:utils.mapToasts.razreshite_dostup_k_geolokatsii_v_nastroykah_bb21887c'),
    position: 'bottom',
    visibilityTime: 4000,
  });
}

/**
 * Показать уведомление о сбросе фильтров
 */
export function showFiltersResetToast(): void {
  showToast({
    type: 'info',
    text1: i18nT('errors:utils.mapToasts.filtry_sbrosheny_f4c70142'),
    text2: i18nT('errors:utils.mapToasts.pokazyvaem_vse_mesta_8b070c80'),
    position: 'bottom',
    visibilityTime: 2000,
  });
}

/**
 * Показать уведомление о добавлении точки маршрута
 */
export function showRoutePointAddedToast(pointNumber: number, isFirst: boolean): void {
  const message = isFirst
    ? i18nT('errors:utils.mapToasts.tochka_a_dobavlena_dobavte_tochku_b_dlya_pos_2c0abe39')
    : i18nT('errors:utils.mapToasts.tochka_value1_dobavlena_133064a2', { value1: String.fromCharCode(64 + pointNumber) });

  showToast({
    type: 'success',
    text1: message,
    position: 'bottom',
    visibilityTime: 2500,
  });
}

/**
 * #3598 — точку маршрута отклонил валидатор (слишком близко к другой точке,
 * лимит точек). Раньше отказ только писался в `routeStore.error`, а его видно
 * лишь в блоке «Итог маршрута» при двух точках: при одном старте клик по карте,
 * поле адреса и карточка места молча ничего не делали.
 */
export function showRoutePointRejectedToast(reason: string): void {
  showToast({
    type: 'error',
    text1: i18nT('errors:utils.mapToasts.tochku_ne_postavit_5b8e1f27'),
    text2: reason,
    position: 'bottom',
    visibilityTime: 4000,
  });
}

/**
 * Показать инструкцию при переключении в режим маршрута
 */
export function showRouteModeTip(): void {
  showToast({
    type: 'info',
    text1: i18nT('errors:utils.mapToasts.nazhmite_na_karte_dlya_dobavleniya_tochek_59a2a685'),
    text2: i18nT('errors:utils.mapToasts.minimum_2_tochki_dlya_postroeniya_marshruta_501ab977'),
    position: 'bottom',
    visibilityTime: 4000,
  });
}
