import {
  getRegistrationPasswordStrengthMeta,
  type RegistrationPasswordStrengthMeta,
} from '@/utils/registrationPasswordStrength';

describe('getRegistrationPasswordStrengthMeta', () => {
  it('returns null for empty password', () => {
    expect(getRegistrationPasswordStrengthMeta('')).toBeNull();
  });

  it('returns weak meta for short simple password', () => {
    expect(getRegistrationPasswordStrengthMeta('123')?.tier).toBe('weak');
    expect(getRegistrationPasswordStrengthMeta('123')?.progress).toBe(33);
    expect(getRegistrationPasswordStrengthMeta('123')?.colorToken).toBe('danger');
  });

  it('returns medium meta for basic compliant password', () => {
    const result = getRegistrationPasswordStrengthMeta('Password123');

    expect(result).toMatchObject<Partial<RegistrationPasswordStrengthMeta>>({
      tier: 'medium',
      label: 'Средний',
      colorToken: 'warning',
      progress: 66,
      width: '66%',
    });
  });

  // #5350: модуль отдаёт имя тематического цвета, а не сам цвет — готовый
  // `DESIGN_TOKENS.colors.*` на native не переключался в тёмной теме.
  it('hands out a theme token name, never a resolved color', () => {
    for (const password of ['123', 'Password123', 'Password123!Test']) {
      const meta = getRegistrationPasswordStrengthMeta(password);

      expect(meta).not.toHaveProperty('color');
      expect(['danger', 'warning', 'success']).toContain(meta?.colorToken);
    }
  });

  it('returns strong meta for complex long password', () => {
    const result = getRegistrationPasswordStrengthMeta('Password123!Test');

    expect(result).toMatchObject<Partial<RegistrationPasswordStrengthMeta>>({
      tier: 'strong',
      label: 'Сильный',
      colorToken: 'success',
      progress: 100,
      width: '100%',
    });
  });
});
