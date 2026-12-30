/**
 * Вспомогательные функции для страницы путешествия
 * Централизация логики для переиспользования и тестирования
 */

import { translate as i18nT } from '@/i18n'
import { formatCompactNumber } from '@/i18n/format'
import { stripToDescriptionText } from '@/utils/seoText'

// ✅ ОПТИМИЗАЦИЯ: Очистка HTML для описания
export function stripToDescription(html?: string, maxLength: number = 160): string {
  const FALLBACK = i18nT('travel:components.travel.utils.travelHelpers.naydi_mesto_dlya_puteshestviya_i_podelis_svo_f40626eb');
  return stripToDescriptionText(html, FALLBACK, maxLength);
}

// Счётчик просмотров: компактную единицу выбирает локаль (#1457).
export function formatViewCount(count: number): string {
  return formatCompactNumber(count);
}

/** С этого числа счётчик просмотров на карточке виден читателю (#2780). */
export const MIN_PUBLIC_VIEW_COUNT = 50;

/**
 * «Просмотров: 1» у свежей статьи читается как «это никто не читал» (#2780):
 * читателю счётчик показывается с порога, автору на своих карточках — всегда.
 */
export function shouldShowViewCount(views: number, options: { isOwner?: boolean } = {}): boolean {
  return views > 0 && (views >= MIN_PUBLIC_VIEW_COUNT || Boolean(options.isOwner));
}
