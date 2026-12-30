// src/utils/networkErrorHandler.ts
// УЛУЧШЕНИЕ: Глобальный обработчик сетевых ошибок

import { ApiError } from '@/api/client';
import { translate as i18nT } from '@/i18n'
import {
  hasOfflineFlag,
  isTimeoutFailure,
  withFailureTag,
} from '@/utils/networkFailureTag';

/**
 * Проверяет, является ли ошибка сетевой
 */
const getGlobalNavigator = () =>
    (globalThis as typeof globalThis & { navigator?: { onLine?: boolean } }).navigator;

export const isNetworkError = (error: any): boolean => {
    if (!error) return false;

    // Проверка для ApiError
    if (error instanceof ApiError) {
        // ApiError с status 0 обычно означает сетевую ошибку
        if (error.status === 0 || hasOfflineFlag(error.data)) {
            return true;
        }
    }

    // Проверка сообщения об ошибке.
    // iOS NSURLError несёт числовой `code` (-1001), `toLowerCase` на числе бросает.
    const message = String(error?.message ?? '').toLowerCase();
    const code = String(error?.code ?? '').toLowerCase();
    const name = String(error?.name ?? '').toLowerCase();

    return (
        message.includes('network') ||
        message.includes('fetch') ||
        message.includes('timeout') ||
        message.includes('failed to fetch') ||
        message.includes('networkerror') ||
        message.includes('нет подключения') ||
        message.includes('интернет') ||
        code === 'network_error' ||
        code === 'econnrefused' ||
        code === 'enetunreach' ||
        code === 'etimedout' ||
        name === 'networkerror' ||
        name === 'typeerror' ||
        (() => {
            const navigatorObject = getGlobalNavigator();
            return Boolean(
                navigatorObject &&
                typeof navigatorObject.onLine === 'boolean' &&
                !navigatorObject.onLine
            );
        })()
    );
};

/**
 * Проверяет, является ли ошибка ошибкой авторизации
 */
export const isAuthError = (error: any): boolean => {
    if (!error) return false;

    if (error instanceof ApiError) {
        return error.status === 401 || error.status === 403;
    }

    const message = error?.message?.toLowerCase() || '';
    return (
        message.includes('unauthorized') ||
        message.includes('forbidden') ||
        message.includes('авторизация') ||
        message.includes('доступ запрещен')
    );
};

/**
 * Проверяет, является ли ошибка ошибкой сервера (5xx)
 */
export const isServerError = (error: any): boolean => {
    if (!error) return false;

    if (error instanceof ApiError) {
        return error.status >= 500 && error.status < 600;
    }

    const message = error?.message?.toLowerCase() || '';
    return message.includes('server error') || message.includes('ошибка сервера');
};

/**
 * Получает понятное сообщение об ошибке для пользователя
 */

export const getUserFriendlyNetworkError = (error: any): string => {
    if (!error) {
        return i18nT('errors:utils.networkErrorHandler.proizoshla_neizvestnaya_oshibka_678842d7');
    }

    // Если это ApiError, используем его сообщение
    if (error instanceof ApiError) {
        if (hasOfflineFlag(error.data) || error.status === 0) {
            return withFailureTag(i18nT('errors:utils.networkErrorHandler.net_podklyucheniya_k_internetu_proverte_vash_76b1a868'), error);
        }
        if (error.status === 401) {
            return i18nT('errors:utils.networkErrorHandler.trebuetsya_avtorizatsiya_pozhaluysta_voydite_e6066fc3');
        }
        if (error.status === 403) {
            return i18nT('errors:utils.networkErrorHandler.dostup_zapreschen_u_vas_net_prav_dlya_vypoln_87f83810');
        }
        if (error.status >= 500) {
            return i18nT('errors:utils.networkErrorHandler.oshibka_servera_pozhaluysta_poprobuyte_pozzh_bec5b04f');
        }
        if (error.status === 404) {
            return i18nT('errors:utils.networkErrorHandler.zaprashivaemyy_resurs_ne_nayden_859798c3');
        }
        return error.message || i18nT('errorsStatic:utils.network.requestFailed');
    }

    // Таймаут опознаём по имени TimeoutError, а не по английскому слову
    // в сообщении: в RU/BE/UK/PL текст локализован и иначе терял тег (#1943).
    if (isTimeoutFailure(error)) {
        return withFailureTag(i18nT('errors:utils.userFriendlyErrors.prevysheno_vremya_ozhidaniya_server_ne_otvec_12fc2b3e'), error);
    }

    // Проверяем тип ошибки
    if (isNetworkError(error)) {
        return withFailureTag(i18nT('errors:utils.networkErrorHandler.net_podklyucheniya_k_internetu_proverte_vash_76b1a868'), error);
    }

    if (isAuthError(error)) {
        return i18nT('errors:utils.networkErrorHandler.trebuetsya_avtorizatsiya_pozhaluysta_voydite_e6066fc3');
    }

    if (isServerError(error)) {
        return i18nT('errors:utils.networkErrorHandler.oshibka_servera_pozhaluysta_poprobuyte_pozzh_bec5b04f');
    }

    // Возвращаем сообщение об ошибке или дефолтное
    return error?.message || i18nT('errorsStatic:utils.network.unknownError');
};
