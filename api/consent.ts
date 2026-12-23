import { appBelievesAuthenticated } from '@/api/authInvalidation';
import { apiClient, ApiError } from '@/api/client';
import type { ConsentType } from '@/utils/actionConsent';

/**
 * Consent-tracking API (Sprint 17 — Legal & Informed Consent, BE #435).
 *
 * Бэкенд хранит факт принятия согласия: (user, consent_type, version, accepted_at).
 * POST идемпотентен — повторное принятие того же (type, version) не дублируется.
 *
 * Локальное хранилище (utils/actionConsent.ts) остаётся источником правды для UX
 * (мгновенный отклик, работа без сети). Серверная запись — для аудита и кросс-
 * девайс. Поэтому здесь всё graceful: ошибки (401 без логина, 404/501 пока эндпоинт
 * не задеплоен, offline) проглатываются и НЕ ломают пользовательский сценарий.
 *
 * NOTE: apiClient.baseURL уже содержит `/api`, поэтому путь без `/api`.
 */

const isExpectedConsentError = (error: unknown): boolean =>
  error instanceof ApiError &&
  (error.status === 401 || error.status === 403 || error.status === 404 || error.status === 501 || error.status === 0);

/**
 * Зафиксировать факт согласия на сервере. Никогда не бросает — при любой ошибке
 * (эндпоинт ещё не задеплоен, offline) тихо завершается: локальная запись уже
 * сделана вызывающей стороной.
 *
 * #2361: гостю запрос не отправляется вовсе. `/user/consents/` требует сессию и
 * отвечает гостю 401, а на 401 транспорт ещё и пробует сессию
 * (`/user/me/verifications/`) — две красные строки в консоли на каждое действие.
 * Гостевое согласие на рассылку уходит полями `/api/subscribe/` (#1522).
 */
export const postConsentRecord = async (
  consentType: ConsentType,
  version = '1',
  isCurrent?: () => boolean,
): Promise<void> => {
  if (!appBelievesAuthenticated() || (isCurrent && !isCurrent())) return;
  try {
    const payload = { consent_type: consentType, version };
    if (isCurrent) {
      // The transport can await native credential reads before sending. Recheck
      // the original owner/recipient at the actual request boundary, not just here.
      await apiClient.post('/user/consents/', payload, undefined, {
        beforeFetch: () => {
          if (!isCurrent()) {
            const error = new Error('Consent scope changed');
            error.name = 'AbortError';
            throw error;
          }
        },
      });
    } else {
      await apiClient.post('/user/consents/', payload);
    }
  } catch (error) {
    if (isExpectedConsentError(error)) return;
    // Непредвиденную ошибку тоже не пробрасываем — трекинг не должен ломать flow.
  }
};

/**
 * #2132: согласие с условиями и правилами сообщества для уже вошедшего аккаунта
 * (вход по паролю и повторное согласие после смены версии). В отличие от
 * `postConsentRecord` ошибку НЕ глотает: экран повторного согласия обязан её
 * показать, а не делать вид, что согласие записано. Бэкенд при регистрации и
 * соцвходе пишет обе записи сам из `terms_version` (#2128); здесь — те же две.
 */
export const acceptTerms = async (version: string, authPublication?: import('@/utils/authTransition').AuthPublicationPermit): Promise<void> => {
  const termsTypes: readonly ConsentType[] = ['terms', 'community_rules'];
  for (const consentType of termsTypes) {
    if (authPublication) await apiClient.request('/user/consents/', { method: 'POST', body: JSON.stringify({ consent_type: consentType, version }), authPublication });
    else await apiClient.post('/user/consents/', { consent_type: consentType, version });
  }
};

/**
 * `GET /user/me/` → `terms_accepted_current` (#2128). `null` — сервер поле не
 * отдал: старый бэкенд или чужой ответ; повторное согласие тогда не требуется.
 */
export const fetchTermsAcceptedCurrent = async (): Promise<boolean | null> => {
  const dto = await apiClient.get<{ terms_accepted_current?: unknown }>('/user/me/');
  return typeof dto?.terms_accepted_current === 'boolean' ? dto.terms_accepted_current : null;
};
