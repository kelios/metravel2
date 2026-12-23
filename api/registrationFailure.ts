import { describeRateLimit, getRetryAfterSeconds } from '@/api/authShared';
import { type RegistrationFailureCode } from '@/utils/authFailure';
import { classifyBackendFieldError, formatBackendFieldError, type KnownBackendFieldError } from '@/utils/errorHelpers';
import { formatPasswordRejection, parsePasswordRejection, type PasswordRejectionReason } from '@/utils/passwordValidationErrors';
import { translate as i18nT } from '@/i18n';

const FIELD_ORDER = ['email', 'username', 'confirmPassword', 'non_field_errors'] as const;
// Exact compatibility token from the old API; never pass a server string through to UI.
const LEGACY_EMAIL_EXISTS = 'Пользователь с таким email уже существует';

type RegistrationFieldError =
  | { field: 'password'; reasons: PasswordRejectionReason[] }
  | { field: typeof FIELD_ORDER[number]; code: KnownBackendFieldError | null };

export type ParsedRegistrationFailure =
  | { reason: 'throttled'; retryAfterSec: number | null }
  | { reason: Exclude<RegistrationFailureCode, 'throttled' | 'network'>; errors: RegistrationFieldError[]; legacyEmailExists: boolean };

const hasFieldError = (value: unknown): boolean =>
  Array.isArray(value) ? value.length > 0 : typeof value === 'string' && value.trim().length > 0;

/** Classify transport body once. No returned domain object holds raw credential/error values. */
export function parseRegistrationFailure(status: number, body: unknown, retryAfterSec: number | null): ParsedRegistrationFailure {
  if (status === 429) return {
    reason: 'throttled',
    retryAfterSec: getRetryAfterSeconds({ status, retryAfterSec, data: body }),
  };
  if (![400, 409, 422].includes(status) || !body || typeof body !== 'object' || Array.isArray(body)) {
    return { reason: 'server', errors: [], legacyEmailExists: false };
  }
  const fields = body as Record<string, unknown>;
  const code = fields.code ?? fields.error;
  const password = parsePasswordRejection(fields.password);
  const errors: RegistrationFieldError[] = password.length ? [{ field: 'password', reasons: password }] : [];
  for (const field of FIELD_ORDER) {
    const raw = fields[field];
    const first = Array.isArray(raw) ? raw[0] : raw;
    if (typeof first === 'string' && first.trim()) errors.push({ field, code: classifyBackendFieldError(first) ?? null });
  }
  const invalid = ['password', ...FIELD_ORDER, 'terms_version'].some(key => hasFieldError(fields[key]));
  const reason = code === 'email_exists' ? 'email_exists'
    : code === 'validation' || code === 'validation_error' ? 'validation'
    : code === 'registration_failed' ? 'server'
    : invalid ? 'validation' : 'server';
  return { reason, errors, legacyEmailExists: typeof fields.error === 'string' && fields.error.trim() === LEGACY_EMAIL_EXISTS };
}

export const formatRegistrationFailure = (failure: ParsedRegistrationFailure): string => {
  if (failure.reason === 'throttled') return describeRateLimit(failure.retryAfterSec);
  const generic = i18nT('errorsStatic:api.auth.registrationErrorTitle');
  const first = failure.errors[0];
  if (first?.field === 'password') return formatPasswordRejection(first.reasons).join('\n') || generic;
  if (first) return first.code ? formatBackendFieldError(first.code) : generic;
  return failure.legacyEmailExists ? i18nT('errorsStatic:api.auth.registrationLegacyEmailExists') : generic;
};
