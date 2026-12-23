import { Platform } from 'react-native';

import { FormValues } from '@/types/types';
import { devError, devWarn } from '@/utils/logger';
import { safeJsonParse } from '@/utils/safeJsonParse';
import { API_BASE_URL as URLAPI, DEFAULT_TIMEOUT } from '@/api/apiConfig';
import {
    describeRateLimit,
    getRetryAfterSeconds,
    parseSocialSession,
    readRetryAfterSeconds,
    withTermsVersion,
    type SocialAuthResponse,
    type SocialSessionPayload,
} from '@/api/authShared';
import {
    authFailure,
    authFailureFromError,
    authFailureReasonFromStatus,
    authRejectionCode,
    passwordResetRejectionCode,
    type AuthAttempt,
    type AuthFailureReason,
    type PasswordResetOutcome,
    type RegistrationFailureCode,
} from '@/utils/authFailure';
import { validatePassword } from '@/utils/aiValidation';
import { fetchWithTimeout } from '@/utils/fetchWithTimeout';
import { getUserFriendlyError } from '@/utils/userFriendlyErrors';
import { retry, isRetryableError } from '@/utils/retry';
import { getSecureItem } from '@/utils/secureStorage';
import { getSessionWriteMark, persistSessionTokens } from '@/utils/authTokenStore';
import { getAuthTransitionRevision, isAuthPublicationInProgress, needsAuthIdentityProof } from '@/utils/authTransition';
import { getCsrfHeader } from '@/utils/csrf';
import { setStorageBatch, removeStorageBatch } from '@/utils/storageBatch';
import {
    ACCESS_TOKEN_STORAGE_KEY,
    getApiRequestCredentials,
    hasUsableAuthCredential,
    shouldUseStoredAuthToken,
} from '@/utils/authPlatform';
import { translate as i18nT } from '@/i18n';
import { localizeBackendFieldError } from '@/utils/errorHelpers';
import { describePasswordRejection } from '@/utils/passwordValidationErrors';
import { fetchAuthSessionIdentityApi, validateWebCookieSessionApi } from '@/api/authIdentity';

const LOGIN = `${URLAPI}/user/login/`;
const LOGOUT = `${URLAPI}/user/logout/`;
const REGISTER = `${URLAPI}/user/registration/`;
const RESETPASSWORDLINK = `${URLAPI}/user/reset-password-link/`;
const CONFIRM_REGISTER = `${URLAPI}/user/confirm-registration/`;
const SETNEWPASSWORD = `${URLAPI}/user/set-password-after-reset/`;
const GOOGLE_LOGIN = `${URLAPI}/user/google-login/`;
const FACEBOOK_LOGIN = `${URLAPI}/user/facebook-login/`;
const FACEBOOK_COMPLETION_START = `${URLAPI}/user/facebook-login/complete/start/`;
const FACEBOOK_COMPLETION_CONFIRM = `${URLAPI}/user/facebook-login/complete/confirm/`;
const PUSH_TOKEN = `${URLAPI}/user/push-token/`;

const getStoredAuthToken = async (): Promise<string | null> =>
    shouldUseStoredAuthToken() ? getSecureItem(ACCESS_TOKEN_STORAGE_KEY) : null;

export { validateWebCookieSessionApi, fetchAuthSessionIdentityApi };

/** Исторический алиас: Google-ветка ниже читает общую форму ответа. */
type GoogleAuthResponse = SocialAuthResponse;

type FacebookAuthResponse = GoogleAuthResponse & {
    error_code?:
        | 'access_token_required'
        | 'facebook_token_invalid'
        | 'facebook_email_completion_required'
        | 'facebook_completion_request_invalid'
        | 'facebook_completion_code_invalid'
        | 'facebook_completion_invalid'
        | 'facebook_account_conflict'
        | string;
    reason_code?: FacebookEmailCompletionReason | string;
    completion_handle?: string;
    expires_in?: number;
    verification_sent?: boolean;
    /** Email из Facebook принадлежит существующему непривязанному аккаунту: привязка — только по коду из письма. */
    existing_account?: boolean;
};

// Тело `POST /user/facebook-login/`. Web и Android шлют access token Graph API,
// iPhone (#1918) — OIDC authentication token режима Meta Limited Login вместе с
// nonce попытки: в Limited Login access token недоступен, а nonce сервер
// сверяет с одноимённым claim токена. Объединение размечено, поэтому «оба
// токена сразу» или «ни одного» не собираются на этапе компиляции — бэкенд
// такой запрос отклоняет.
export type FacebookCredentialPayload =
    | { kind: 'access_token'; accessToken: string }
    | { kind: 'authentication_token'; authenticationToken: string; nonce: string };

export type FacebookEmailCompletionReason =
    | 'facebook_email_permission_missing'
    | 'facebook_primary_email_unavailable';

export type FacebookAuthResult =
    | { status: 'authenticated'; user: SocialSessionPayload }
    | {
        status: 'email_completion_required';
        completionHandle: string;
        reasonCode: FacebookEmailCompletionReason;
        expiresIn: number;
        // Флаг, а не новый reason_code: сборки в сторах отклоняют незнакомый код.
        existingAccount: boolean;
    }
    // `reason` — общая таксономия отказа (#1944). Facebook-форма показывает
    // `message`, но причина нужна общему финишеру соц-входа в сторе.
    | { status: 'error'; message: string; errorCode?: string; reason?: AuthFailureReason };

export type FacebookCompletionStartResult =
    | { status: 'verification_sent' }
    | { status: 'error'; message: string; errorCode?: string; reason?: AuthFailureReason };

/**
 * #1946: тот же контракт, что и у пароля выше и у Facebook-ветки ниже — текст
 * отказа всегда собственный и локализованный, тело ответа лишь выбирает ключ.
 *
 * Раньше `payload.detail || error || message` (и `non_field_errors`/`id_token`)
 * выигрывали у ключей ниже, а `users/views.py` action `google_login` отдаёт
 * только англоязычные технические строки — `id_token is required`,
 * `Google token is invalid`, `Google email is not verified`. Машиночитаемого
 * `error_code`, как у Facebook, у него нет, поэтому RU/BE/UK/PL показывали эту
 * отладочную латиницу как текст ошибки входа. Статус — единственный стабильный
 * признак, и он же оставлен без изменений для причины (#1944).
 */
const getGoogleAuthErrorMessage = (status: number): string => {
    if (status === 401 || status === 403) {
        return i18nT('errorsStatic:api.auth.googleAccountNotConfirmed');
    }
    if (status >= 500) {
        return i18nT('errorsStatic:api.auth.googleUnavailable');
    }
    return i18nT('errorsStatic:api.auth.googleSignInFailed');
};

/** Тело отказа входа: `code` (#1993) и текст — fallback для старого бэкенда без `code`. */
type LoginRejectionPayload = Pick<SocialAuthResponse, 'detail' | 'error' | 'message'> & { code?: unknown };
type LoginHttpError = Error & { status: number; detail?: string; rejectionCode?: string };

/**
 * #1944: результат входа несёт причину отказа, а `Alert` отсюда убран.
 * Раньше любая неудача возвращала `null`, форма трактовала его как «неверный
 * пароль», а транспортный сбой дополнительно всплывал модальным окном — при
 * обрыве связи пользователь видел два противоречивых сообщения сразу.
 */
export const loginApi = async (
    email: string,
    password: string,
): Promise<AuthAttempt<SocialSessionPayload>> => {
    try {
        if (!password || password.trim().length === 0) {
            return authFailure('rejected', i18nT('errorsStatic:api.auth.emptyPassword'));
        }

        const trimmedEmail = (email ?? '').trim();
        if (!trimmedEmail) {
            return authFailure('rejected', i18nT('errorsStatic:api.auth.emptyEmail'));
        }

        const response = await retry(
            async () => {
                const res = await fetchWithTimeout(LOGIN, {
                    method: 'POST',
                    ...getApiRequestCredentials(),
                    headers: { 'Content-Type': 'application/json', ...getCsrfHeader() },
                    body: JSON.stringify({ email: trimmedEmail, password }),
                }, DEFAULT_TIMEOUT, { retry: false, authPurpose: 'issuance' });
                // Проверяем статус внутри retry; общий предикат читает структурированный
                // HTTP-статус, а сообщение и тело отказа остаются для существующего UI.
                if (!res.ok) {
                    // Тело читаем ДО throw — иначе причина отказа (`code`, #1993, и
                    // текст `detail`/`error`/`message` для старого бэкенда) теряется,
                    // и 401 показывается как «Неверный email или пароль» независимо от
                    // реальной причины отказа.
                    const errorPayload = await safeJsonParse<LoginRejectionPayload>(res, {});
                    const detail = errorPayload.detail || errorPayload.error || errorPayload.message;
                    const httpError = new Error(`Login failed: ${res.status}`) as LoginHttpError;
                    httpError.status = res.status;
                    if (typeof detail === 'string' && detail.trim()) {
                        httpError.detail = detail.trim();
                    }
                    if (typeof errorPayload.code === 'string' && errorPayload.code.trim()) {
                        httpError.rejectionCode = errorPayload.code.trim();
                    }
                    throw httpError;
                }
                return res;
            },
            {
                maxAttempts: 2,
                delay: 500,
                shouldRetry: (error) => {
                    return isRetryableError(error) && !error.message.includes('401') && !error.message.includes('403');
                }
            }
        );

        const json = await safeJsonParse<SocialAuthResponse>(response, {});

        const user = parseSocialSession(json);
        if (user) return { ok: true, user };
        // Сервер ответил 2xx без сессии — это его сбой, а не ошибка пользователя.
        return authFailure('server', i18nT('errorsStatic:api.auth.signInFailed'));
    } catch (error: unknown) {
        devError('Login error:', error);
        const rawMessage = error instanceof Error ? error.message : '';
        const failedStatus = rawMessage.match(/Login failed: (\d{3})/);
        if (failedStatus) {
            const status = Number(failedStatus[1]);
            const { detail, rejectionCode } = error as LoginHttpError;
            if (status === 401 || status === 403 || status === 400) {
                // #1946: строку бэкенда НЕ показываем как есть — она всегда
                // русская, и в EN/BE/UK/PL форма входа показывала её поверх
                // собственного локализованного текста. Тело ответа только ВЫБИРАЕТ
                // ключ приложения, и выбирает его явный `code` (#2042), а текст —
                // лишь при его отсутствии: причина #1945 («аккаунт не
                // активирован») доходит до пользователя на его языке.
                return authFailure(
                    'rejected',
                    authRejectionCode({ code: rejectionCode, detail }) === 'account_not_activated'
                        ? i18nT('errorsStatic:api.auth.accountNotActivated')
                        : i18nT('errorsStatic:api.auth.invalidCredentials'),
                );
            }
            // 5xx/429/прочее — серверная/временная ошибка. `detail` сюда намеренно
            // НЕ подставляется по той же причине, что и в ветке 400/401/403 выше
            // (#1946): DRF отдаёт такие тексты (например throttle) на языке
            // сервера, а не пользователя. Сырая строка бэкенда не попадает в форму
            // входа ни на одном статусе.
            return authFailure(
                authFailureReasonFromStatus(status),
                i18nT('errorsStatic:api.auth.serviceUnavailable'),
            );
        }
        return authFailureFromError(error, i18nT('errorsStatic:api.auth.signInFailed'));
    }
};

export const logoutApi = async () => {
    const token = await getStoredAuthToken();
    const response = await fetchWithTimeout(LOGOUT, {
        method: 'POST',
        ...getApiRequestCredentials(),
        headers: {
            ...(token ? { Authorization: `Token ${token}` } : {}),
            'Content-Type': 'application/json',
            ...getCsrfHeader(),
        },
    }, DEFAULT_TIMEOUT, { retry: false, authPurpose: 'logout-cleanup' });
    if (!response.ok) {
        throw new Error(`Logout failed with HTTP ${response.status}`);
    }
};

/**
 * #2042: бэкенд (#1993) на любой корректный email отвечает одинаково —
 * `200 {code: "password_reset_requested", message: …}`, есть аккаунт или нет;
 * некорректный email — `400`. Тело ответа не показываем (#1946): успех — своя
 * нейтральная строка приложения, одна для известного и неизвестного адреса, а
 * ошибки выбираются по статусу.
 */
export const resetPasswordLinkApi = async (email: string): Promise<PasswordResetOutcome> => {
    // Keep the registered mailbox intact. HTML sanitization can remove a valid local part (oncall=…).
    const address = email.trim();
    if (!address) {
        return authFailure('rejected', i18nT('errorsStatic:api.auth.emptyEmail'));
    }

    try {
        const response = await fetchWithTimeout(RESETPASSWORDLINK, {
            method: 'POST',
            ...getApiRequestCredentials(),
            headers: { 'Content-Type': 'application/json', ...getCsrfHeader() },
            body: JSON.stringify({ email: address }),
        }, DEFAULT_TIMEOUT, { retry: false });

        if (response.ok) {
            return { ok: true, message: i18nT('errorsStatic:api.auth.passwordResetRequested') };
        }
        if (response.status === 400) {
            return authFailure('rejected', i18nT('errorsStatic:api.backendErrors.invalidEmail'));
        }
        return authFailure(
            authFailureReasonFromStatus(response.status),
            response.status === 429
                ? i18nT('errorsStatic:api.misc.tooManyAttempts')
                : i18nT('errorsStatic:api.auth.resetInstructionsFailed'),
        );
    } catch (error) {
        if (__DEV__) {
            console.error(error);
        }
        return authFailureFromError(error, i18nT('errorsStatic:api.auth.resetInstructionsFailed'));
    }
};

/**
 * #2127: слой api не показывает интерфейс — причину отказа и текст успеха
 * возвращает экрану (раньше показывал `Alert.alert`, который на web пуст, а экран
 * на `false` писал общий «Не удалось изменить пароль» и терял причину).
 */
export const setNewPasswordApi = async (
    password_reset_token: string,
    password: string,
): Promise<PasswordResetOutcome> => {
    try {
        const passwordValidation = validatePassword(password);
        if (!passwordValidation.valid) {
            return authFailure('rejected', passwordValidation.error || i18nT('errorsStatic:api.auth.passwordRequirements'));
        }

        const response = await fetchWithTimeout(SETNEWPASSWORD, {
            method: 'POST',
            ...getApiRequestCredentials(),
            headers: { 'Content-Type': 'application/json', ...getCsrfHeader() },
            body: JSON.stringify({ password, password_reset_token }),
        }, DEFAULT_TIMEOUT);

        if (!response.ok) {
            // #2177: тело отказа читаем, чтобы отличить недействительную ссылку от
            // прочих отказов; строку сервера не показываем — форма тела лишь выбирает
            // собственный локализованный текст.
            const rejection = await safeJsonParse<unknown>(response, null);
            const code = passwordResetRejectionCode(response.status, rejection);
            if (code === 'link_invalid') {
                return { ...authFailure('rejected', i18nT('errorsStatic:api.auth.passwordResetLinkInvalid')), code };
            }
            // #4232: слабый пароль — `400 {"password": [...]}`; ссылка при этом
            // остаётся действительной, поэтому нужен не общий отказ, а причины.
            const passwordReasons = response.status === 400 ? describePasswordRejection(rejection) : null;
            if (passwordReasons) return authFailure('rejected', passwordReasons);
            if (response.status === 429) {
                return authFailure('server', describeRateLimit(readRetryAfterSeconds(response)));
            }
            return authFailure(
                authFailureReasonFromStatus(response.status),
                i18nT('errorsStatic:api.auth.passwordChangeFailed'),
            );
        }

        const json = await safeJsonParse<{ success?: boolean; detail?: string; message?: string }>(response, {});
        if (json.success || json.detail) {
            return { ok: true, message: json.detail || i18nT('errorsStatic:api.auth.passwordChanged') };
        }
        return authFailure('rejected', getUserFriendlyError(json.message || i18nT('errorsStatic:api.auth.passwordChangeFailed')));
    } catch (error) {
        if (__DEV__) {
            console.error(error);
        }
        return authFailureFromError(error, i18nT('errorsStatic:api.auth.passwordChangeFailed'));
    }
};

/**
 * Ключи снимков гостевого прогресса, принятых сервером до регистрации:
 * подтверждение по письму перенесёт их в аккаунт в любом браузере.
 */
export type RegistrationHandoffKeys = {
    /** Квест (#2739/#2749) → `quest_handoff_session_key`. */
    questHandoffSessionKey?: string | null;
    /** Адвент-календарь (#2939) → `advent_handoff_session_key`. */
    adventHandoffSessionKey?: string | null;
    /** Игры (#4404, бэкенд #4279) → `games_handoff_session_key`. */
    gamesHandoffSessionKey?: string | null;
};

/**
 * #4237: текст отказа регистрации. Сервер #4232 отвечает:
 * - `400 {"password": ["…"]}` — причины Django `validate_password`;
 * - `400 {"email": ["…"]}` / `{"non_field_errors": [...]}` — поля DRF;
 * - `400 {"error": "registration_failed"}` — код сбоя без текста;
 * - `429` с `Retry-After` — лимит попыток.
 * Старый бэкенд отвечал `{"error": "<текст>"}` — такой текст показываем как раньше.
 */
const REGISTRATION_FIELD_ORDER = ['email', 'username', 'confirmPassword', 'non_field_errors'] as const;
const MACHINE_CODE = /^[a-z][a-z0-9_]*$/;

export const describeRegistrationRejection = (
    status: number,
    body: unknown,
    retryAfterSec: number | null,
): string => {
    if (status === 429) {
        return describeRateLimit(retryAfterSec ?? getRetryAfterSeconds({ status, data: body }));
    }
    const generic = i18nT('errorsStatic:api.auth.registrationErrorTitle');
    const passwordReasons = describePasswordRejection(body);
    if (passwordReasons) return passwordReasons;
    if (!body || typeof body !== 'object' || Array.isArray(body)) return generic;
    const fields = body as Record<string, unknown>;
    for (const field of REGISTRATION_FIELD_ORDER) {
        const message = localizeBackendFieldError(fields[field]);
        if (message) return message;
    }
    const legacy = typeof fields.error === 'string' ? fields.error.trim() : '';
    return legacy && !MACHINE_CODE.test(legacy) ? legacy : generic;
};

// #4224. A 201 never discloses whether the mailbox is registered.
// Only a structured rejection can supply a reason. Never forward field values.
function registrationFailureCode(status: number, body: unknown): RegistrationFailureCode {
    if (status === 429) return 'throttled';
    if (![400, 409, 422].includes(status) || !body || typeof body !== 'object') return 'server';
    const fields = body as Record<string, unknown>;
    const code = fields.code ?? fields.error;
    if (code === 'email_exists') return 'email_exists';
    if (code === 'validation' || code === 'validation_error') return 'validation';
    if (code === 'registration_failed') return 'server';
    const invalid = ['password', ...REGISTRATION_FIELD_ORDER, 'terms_version'].some(key => {
        const value = fields[key];
        return Array.isArray(value) ? value.length > 0 : typeof value === 'string' && value.trim().length > 0;
    });
    return invalid ? 'validation' : 'server';
}

type RegistrationResult =
    | { ok: true; message: string }
    | { ok: false; message: string; reason: RegistrationFailureCode };

export const registration = async (
    values: FormValues,
    termsVersion?: string,
    handoffKeys: RegistrationHandoffKeys = {},
): Promise<RegistrationResult> => {
    const { questHandoffSessionKey, adventHandoffSessionKey, gamesHandoffSessionKey } = handoffKeys;
    try {
        if (values.password) {
            const passwordValidation = validatePassword(values.password);
            if (!passwordValidation.valid) {
                // Причина уходит экрану в ответе; слой api интерфейс не показывает (#2127).
                const fallbackMessage = i18nT('errorsStatic:api.auth.passwordRequirements');
                return { ok: false, reason: 'validation', message: passwordValidation.error || fallbackMessage };
            }
        }

        // POST is not idempotent. Replaying a lost acknowledgement can invalidate the first link.
        const response = await fetchWithTimeout(REGISTER, {
            method: 'POST',
            ...getApiRequestCredentials(),
            headers: { 'Content-Type': 'application/json', ...getCsrfHeader() },
            body: JSON.stringify({
                ...withTermsVersion(values, termsVersion),
                ...(questHandoffSessionKey ? { quest_handoff_session_key: questHandoffSessionKey } : {}),
                ...(adventHandoffSessionKey ? { advent_handoff_session_key: adventHandoffSessionKey } : {}),
                ...(gamesHandoffSessionKey ? { games_handoff_session_key: gamesHandoffSessionKey } : {}),
            }),
        }, DEFAULT_TIMEOUT, { retry: false });

        if (!response.ok) {
            const body = await safeJsonParse<unknown>(response, {});
            return {
                ok: false,
                reason: registrationFailureCode(response.status, body),
                message: describeRegistrationRejection(response.status, body, readRetryAfterSeconds(response)),
            };
        }

        // #4232: бэкенд отвечает `201 {"code": "registration_requested"}` и для
        // новой, и для занятой почты — без id и без токена. Сессии после
        // регистрации нет (вход — только по ссылке активации), поэтому ответ не
        // читаем и ничего не сохраняем: успех — просьба проверить почту.
        return { ok: true, message: i18nT('errorsStatic:api.auth.registrationRequested') };
    } catch (error: unknown) {
        const failure = authFailureFromError(error, i18nT('errorsStatic:api.auth.registrationErrorTitle'));
        return { ok: false, reason: failure.reason === 'network' ? 'network' : 'server', message: failure.message };
    }
};

/** Подтверждение отклонено лимитом попыток; повтор возможен через `retryAfterSec`. */
export class AccountConfirmationRateLimitedError extends Error {
    readonly status = 429;
    constructor(readonly retryAfterSec: number | null) {
        super(describeRateLimit(retryAfterSec));
        this.name = 'AccountConfirmationRateLimitedError';
    }
}

/**
 * Ответ `POST /user/confirm-registration/`.
 *
 * 200 — прежний один шаг: `userToken` и личность вошедшего, сессия записана.
 * 202 `password_setup_required` (#4242) — ссылку открыли не там, где шла
 * регистрация (нет куки `registrationProof`): пароль регистранта сброшен, сессии
 * нет, вместо неё — токен установки пароля, равный ссылке сброса из письма.
 * Старый бэкенд 202 не отдаёт, поэтому оба поля необязательны.
 */
export type AccountConfirmationResponse = {
    userToken?: string;
    userName?: string;
    userId?: string | number;
    refreshToken?: string;
    /** Перенесённый гостевой прогресс квеста (#2749); разбирает `parseQuestHandoff`. */
    quest_handoff?: unknown;
    code?: 'password_setup_required' | (string & {});
    detail?: string;
    password_reset_token?: string;
    non_field_errors?: string[];
    /** Verified HTTP 400 activation-link rejection, not a generic service failure. */
    invalidLink?: true;
};

export const confirmAccount = async (hash: string, current: () => boolean): Promise<AccountConfirmationResponse> => {
    const mark = getSessionWriteMark();
    try {
        if (!isAuthPublicationInProgress() || !current()) throw new Error(i18nT('errorsStatic:api.auth.confirmationFailed'));
        const response = await fetchWithTimeout(CONFIRM_REGISTER, {
            method: 'POST',
            ...getApiRequestCredentials(),
            headers: { 'Content-Type': 'application/json', ...getCsrfHeader() },
            body: JSON.stringify({ hash }),
        }, DEFAULT_TIMEOUT, { retry: false, authPurpose: 'issuance' });

        // #4237: ссылку активации подтверждают не чаще 5 раз в минуту. Отказ по
        // лимиту — отдельная ошибка со временем повтора, а не «ссылка неверна».
        if (response.status === 429) {
            throw new AccountConfirmationRateLimitedError(readRetryAfterSeconds(response));
        }

        const jsonResponse = await safeJsonParse<AccountConfirmationResponse>(response, {});
        const invalidActivationKey = (value: unknown) =>
            typeof value === 'string' && ['Не корректное значение ключа активации или данный ключ отсутсвует в системе',
                'Не корректное значение ключа активации или данный ключ отсуттсвует в системе'].includes(value.trim());
        if (response.status === 400 && (
            jsonResponse?.code === 'activation_token_expired'
            || invalidActivationKey(jsonResponse?.detail)
            || (Array.isArray(jsonResponse?.non_field_errors) && jsonResponse.non_field_errors.some(invalidActivationKey))
        )) {
            return { invalidLink: true };
        }
        // Never install credentials or label a valid link expired based on an
        // upstream error body, malformed response or missing success fields.
        if (!response.ok || !jsonResponse || typeof jsonResponse !== 'object' || Array.isArray(jsonResponse)) {
            throw new Error(i18nT('errorsStatic:api.auth.confirmationFailed'));
        }
        if (response.status === 202) {
            if (jsonResponse.code === 'password_setup_required' && typeof jsonResponse.password_reset_token === 'string'
                && jsonResponse.password_reset_token.trim()) return jsonResponse;
            throw new Error(i18nT('errorsStatic:api.auth.confirmationFailed'));
        }
        if (response.status !== 200 || typeof jsonResponse.userToken !== 'string' || !jsonResponse.userToken.trim()) {
            throw new Error(i18nT('errorsStatic:api.auth.confirmationFailed'));
        }

        if (jsonResponse.userToken) {
            const userId = jsonResponse.userId;
            if ((typeof userId !== 'string' && typeof userId !== 'number') || String(userId).trim() === '') {
                throw new Error(i18nT('errorsStatic:api.auth.confirmationFailed'));
            }
            if (!current()) throw new Error(i18nT('errorsStatic:api.auth.confirmationFailed'));
            const written = await persistSessionTokens(jsonResponse.userToken, jsonResponse.refreshToken, { expectedMark: mark, isCurrent: current });
            if (written === 'superseded' || !current()) throw new Error(i18nT('errorsStatic:api.auth.confirmationFailed'));
            const persistedMark = getSessionWriteMark();
            if (!shouldUseStoredAuthToken() || needsAuthIdentityProof()) {
                const revision = getAuthTransitionRevision();
                const actual = await fetchAuthSessionIdentityApi().catch(() => {
                    throw new Error(i18nT('errorsStatic:api.auth.confirmationFailed'));
                });
                if (actual !== String(userId) || revision !== getAuthTransitionRevision() || !current()) {
                    throw new Error(i18nT('errorsStatic:api.auth.confirmationFailed'));
                }
            }
            if (persistedMark !== getSessionWriteMark()) throw new Error(i18nT('errorsStatic:api.auth.confirmationFailed'));
            await setStorageBatch([
                ['userName', jsonResponse.userName || ''],
                ['userId', String(userId)],
                ['isSuperuser', 'false'],
            ]);
            // На общем устройстве в storage мог остаться аватар предыдущего аккаунта:
            // у только что подтверждённого его нет, а `checkAuthentication` восстановил
            // бы чужой. Пишем ту же тройку ключей, что и обычный вход. (#1462)
            if (!current() || persistedMark !== getSessionWriteMark()) throw new Error(i18nT('errorsStatic:api.auth.confirmationFailed'));
            await removeStorageBatch(['userAvatar']);
        }
        return jsonResponse;
    } catch (error: unknown) {
        if (error instanceof AccountConfirmationRateLimitedError) throw error;
        const msg = error instanceof Error ? error.message : i18nT('errorsStatic:api.auth.confirmationFailed');
        throw new Error(msg);
    }
};

/** #1944: тот же контракт, что и у `loginApi` — причина отказа вместо `null` и `Alert`. */
export const googleAuthApi = async (
    idToken: string,
    termsVersion?: string,
): Promise<AuthAttempt<SocialSessionPayload>> => {
    try {
        const trimmedToken = String(idToken || '').trim();
        if (!trimmedToken) {
            return authFailure('rejected', i18nT('errorsStatic:api.auth.googleIdTokenMissing'));
        }

        const response = await retry(
            async () => {
                return await fetchWithTimeout(GOOGLE_LOGIN, {
                    method: 'POST',
                    ...getApiRequestCredentials(),
                    headers: { 'Content-Type': 'application/json', ...getCsrfHeader() },
                    body: JSON.stringify(withTermsVersion({ id_token: trimmedToken }, termsVersion)),
                }, DEFAULT_TIMEOUT, { retry: false, authPurpose: 'issuance' });
            },
            {
                maxAttempts: 2,
                delay: 500,
                shouldRetry: (error) => {
                    return isRetryableError(error) && !error.message.includes('401') && !error.message.includes('403');
                }
            }
        );

        const json = await safeJsonParse<GoogleAuthResponse>(response, {});

        if (!response.ok) {
            return authFailure(
                authFailureReasonFromStatus(response.status),
                getGoogleAuthErrorMessage(response.status),
            );
        }

        const user = parseSocialSession(json);
        if (user) return { ok: true, user };
        return authFailure('server', i18nT('errorsStatic:api.auth.googleServerTokenMissing'));
    } catch (error: unknown) {
        devError('Google auth error:', error);
        return authFailureFromError(error, i18nT('errorsStatic:api.auth.googleSignInFailed'));
    }
};

const getFacebookAuthErrorMessage = (
    payload: Partial<FacebookAuthResponse>,
    status: number,
    retryAfterSec: number | null = null,
): string => {
    // #4237: проверка кода из письма ограничена 5 попытками в минуту — отказ по
    // лимиту не «код неверный», а «подождите» со временем повтора.
    if (status === 429) return describeRateLimit(retryAfterSec);
    switch (payload.error_code) {
        case 'access_token_required':
            return i18nT('errorsStatic:api.auth.facebookAccessTokenMissing');
        case 'facebook_token_invalid':
            return i18nT('errorsStatic:api.auth.facebookTokenInvalid');
        case 'facebook_email_required':
            return i18nT('errorsStatic:api.auth.facebookEmailRequired');
        case 'facebook_completion_request_invalid':
            return i18nT('errorsStatic:api.auth.facebookCompletionRequestInvalid');
        case 'facebook_completion_code_invalid':
            return i18nT('errorsStatic:api.auth.facebookCompletionCodeInvalid');
        case 'facebook_completion_invalid':
            return i18nT('errorsStatic:api.auth.facebookCompletionInvalid');
        case 'facebook_account_conflict':
            return i18nT('errorsStatic:api.auth.facebookAccountConflict');
        default:
            if (status >= 500) return i18nT('errorsStatic:api.auth.facebookUnavailable');
            return i18nT('errorsStatic:api.auth.facebookSignInFailed');
    }
};

const facebookErrorResult = (
    payload: Partial<FacebookAuthResponse>,
    response: Response,
): FacebookAuthResult => ({
    status: 'error',
    errorCode: payload.error_code,
    reason: authFailureReasonFromStatus(response.status),
    message: getFacebookAuthErrorMessage(payload, response.status, readRetryAfterSeconds(response)),
});

const parseFacebookCompletion = (
    payload: FacebookAuthResponse,
): Extract<FacebookAuthResult, { status: 'email_completion_required' }> | null => {
    if (payload.error_code !== 'facebook_email_completion_required') return null;
    const completionHandle = String(payload.completion_handle || '').trim();
    const expiresIn = Number(payload.expires_in);
    const reasonCode = payload.reason_code;
    if (
        !completionHandle ||
        !Number.isFinite(expiresIn) ||
        expiresIn <= 0 ||
        (reasonCode !== 'facebook_email_permission_missing' &&
            reasonCode !== 'facebook_primary_email_unavailable')
    ) {
        return null;
    }
    return {
        status: 'email_completion_required',
        completionHandle,
        reasonCode,
        expiresIn,
        existingAccount: payload.existing_account === true,
    };
};

// Пустой токен (и пустой nonce у Limited Login) — это тот же отказ
// `access_token_required`, что отдаёт сервер: код сохранён ради совместимости
// клиентов, текст общий для обеих форм credential.
export const getFacebookLoginBody = (
    credential: FacebookCredentialPayload,
    termsVersion?: string,
): Record<string, string> | null => {
    if (credential.kind === 'authentication_token') {
        const token = String(credential.authenticationToken || '').trim();
        const nonce = String(credential.nonce || '').trim();
        if (!token || !nonce) return null;
        return withTermsVersion({ authentication_token: token, nonce }, termsVersion);
    }
    const token = String(credential.accessToken || '').trim();
    if (!token) return null;
    return withTermsVersion({ access_token: token }, termsVersion);
};

export const facebookAuthApi = async (
    credential: FacebookCredentialPayload,
    termsVersion?: string,
): Promise<FacebookAuthResult> => {
    try {
        const body = getFacebookLoginBody(credential, termsVersion);
        if (!body) {
            return {
                status: 'error',
                errorCode: 'access_token_required',
                message: i18nT('errorsStatic:api.auth.facebookAccessTokenMissing'),
            };
        }

        const response = await retry(
            async () => fetchWithTimeout(FACEBOOK_LOGIN, {
                method: 'POST',
                ...getApiRequestCredentials(),
                headers: { 'Content-Type': 'application/json', ...getCsrfHeader() },
                body: JSON.stringify(body),
            }, DEFAULT_TIMEOUT, { retry: false, authPurpose: 'issuance' }),
            {
                maxAttempts: 2,
                delay: 500,
                shouldRetry: (error) =>
                    isRetryableError(error) &&
                    !error.message.includes('400') &&
                    !error.message.includes('401') &&
                    !error.message.includes('409'),
            },
        );

        const json = await safeJsonParse<FacebookAuthResponse>(response, {});
        if (!response.ok) {
            const completion = parseFacebookCompletion(json);
            if (response.status === 409 && completion) return completion;
            return facebookErrorResult(json, response);
        }
        const user = parseSocialSession(json);
        if (user) return { status: 'authenticated', user };
        return {
            status: 'error',
            message: i18nT('errorsStatic:api.auth.facebookServerTokenMissing'),
        };
    } catch (error: unknown) {
        devError('Facebook auth error:', error);
        const failure = authFailureFromError(error, i18nT('errorsStatic:api.auth.facebookSignInFailed'));
        return { status: 'error', reason: failure.reason, message: failure.message };
    }
};

export const startFacebookEmailCompletionApi = async (
    completionHandle: string,
    email: string,
): Promise<FacebookCompletionStartResult> => {
    try {
        const response = await fetchWithTimeout(FACEBOOK_COMPLETION_START, {
            method: 'POST',
            ...getApiRequestCredentials(),
            headers: { 'Content-Type': 'application/json', ...getCsrfHeader() },
            body: JSON.stringify({ completion_handle: completionHandle, email: email.trim() }),
        }, DEFAULT_TIMEOUT);
        const json = await safeJsonParse<FacebookAuthResponse>(response, {});
        if (response.ok && json.verification_sent === true) {
            return { status: 'verification_sent' };
        }
        return {
            status: 'error',
            errorCode: json.error_code,
            message: getFacebookAuthErrorMessage(json, response.status, readRetryAfterSeconds(response)),
        };
    } catch (error: unknown) {
        devError('Facebook email completion start error:', error);
        const failure = authFailureFromError(error, i18nT('errorsStatic:api.auth.facebookSignInFailed'));
        return { status: 'error', reason: failure.reason, message: failure.message };
    }
};

export const confirmFacebookEmailCompletionApi = async (
    completionHandle: string,
    code: string,
    termsVersion?: string,
): Promise<FacebookAuthResult> => {
    try {
        const response = await fetchWithTimeout(FACEBOOK_COMPLETION_CONFIRM, {
            method: 'POST',
            ...getApiRequestCredentials(),
            headers: { 'Content-Type': 'application/json', ...getCsrfHeader() },
            body: JSON.stringify(
                withTermsVersion({ completion_handle: completionHandle, code: code.trim() }, termsVersion),
            ),
        }, DEFAULT_TIMEOUT, { retry: false, authPurpose: 'issuance' });
        const json = await safeJsonParse<FacebookAuthResponse>(response, {});
        if (!response.ok) return facebookErrorResult(json, response);
        const user = parseSocialSession(json);
        if (user) return { status: 'authenticated', user };
        return {
            status: 'error',
            message: i18nT('errorsStatic:api.auth.facebookServerTokenMissing'),
        };
    } catch (error: unknown) {
        devError('Facebook email completion confirm error:', error);
        return { status: 'error', message: getUserFriendlyError(error) };
    }
};

/**
 * AND-05: Register Expo push token on the backend.
 * Sends the push token so the server can send notifications to this device.
 * Silently fails — push token registration is non-critical.
 */
export const registerPushTokenApi = async (pushToken: string): Promise<boolean> => {
    try {
        const token = await getStoredAuthToken();
        if (!hasUsableAuthCredential(token)) return false;

        const response = await fetchWithTimeout(PUSH_TOKEN, {
            method: 'POST',
            ...getApiRequestCredentials(),
            headers: {
                ...(token ? { Authorization: `Token ${token}` } : {}),
                'Content-Type': 'application/json',
                ...getCsrfHeader(),
            },
            body: JSON.stringify({
                push_token: pushToken,
                platform: Platform.OS,
            }),
        }, DEFAULT_TIMEOUT);

        return response.ok;
    } catch {
        devWarn('Push token registration unavailable');
        return false;
    }
};

/**
 * Idempotent DELETE /api/user/push-token/ (#1680). Removes only this device
 * token while the auth credential is still live. Backend contract is
 * `{ push_token }` and 204; extra fields are not part of the unregister
 * serializer. Non-2xx is never reported as success.
 */
export const deletePushTokenApi = async (pushToken: string): Promise<boolean> => {
    try {
        const token = await getStoredAuthToken();
        if (!hasUsableAuthCredential(token) || !pushToken) return false;

        const response = await fetchWithTimeout(PUSH_TOKEN, {
            method: 'DELETE',
            ...getApiRequestCredentials(),
            headers: {
                ...(token ? { Authorization: `Token ${token}` } : {}),
                'Content-Type': 'application/json',
                ...getCsrfHeader(),
            },
            body: JSON.stringify({
                push_token: pushToken,
            }),
        }, DEFAULT_TIMEOUT, { retry: false, authPurpose: 'logout-cleanup' });

        return response.status === 204 || response.ok;
    } catch {
        devWarn('Push token removal unavailable');
        return false;
    }
};
