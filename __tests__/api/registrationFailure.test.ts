import { formatRegistrationFailure, parseRegistrationFailure } from '@/api/registrationFailure';
import { i18n, translate as i18nT } from '@/i18n';

describe('registration refusal domain and localized presentation', () => {
  it.each([400, 409, 422])('orders known field reasons and never retains submitted values (%s)', status => {
    const rejected = parseRegistrationFailure(status, {
      email: ['Enter a valid email address.'],
      username: ['Synthetic private token or value'],
      password: ['The password is too similar to the private-input.'],
      error: 'private-email@example.test',
    }, null);
    expect(rejected).toEqual({ reason: 'validation', legacyEmailExists: false, errors: [
      { field: 'password', reasons: [{ kind: 'tooSimilar' }] },
      { field: 'email', code: 'invalidEmail' }, { field: 'username', code: null },
    ] });
    expect(JSON.stringify(rejected)).not.toContain('private');
  });

  it.each(['ru', 'be', 'uk', 'pl', 'en'])('renders safe localized explanations after parsing (%s)', async locale => {
    const good = parseRegistrationFailure(400, { email: ['Enter a valid email address.'] }, null);
    const unknown = parseRegistrationFailure(400, { email: ['private-input@example.test'], error: 'private-password' }, null);
    const previous = i18n.language;
    await i18n.changeLanguage(locale);
    try {
      expect(formatRegistrationFailure(good)).toBe(i18nT('errorsStatic:api.backendErrors.invalidEmail'));
      expect(formatRegistrationFailure(unknown)).toBe(i18nT('errorsStatic:api.auth.registrationErrorTitle'));
      expect(formatRegistrationFailure(unknown)).not.toContain('private');
    } finally { await i18n.changeLanguage(previous); }
  });

  it('keeps rate limits bounded and does not infer a known user from unknown errors or a server failure', () => {
    expect(parseRegistrationFailure(429, { retry_after: 999999 }, null)).toEqual({ reason: 'throttled', retryAfterSec: 86400 });
    expect(parseRegistrationFailure(500, { code: 'email_exists', email: 'secret' }, null))
      .toEqual({ reason: 'server', errors: [], legacyEmailExists: false });
    expect(parseRegistrationFailure(400, 'private field value', null))
      .toEqual({ reason: 'server', errors: [], legacyEmailExists: false });
  });
});
