import { isBiometricGateLaunchSettled, resolveBiometricGateView, type BiometricGateViewInput } from '@/components/layout/biometricGateModel';
const base: BiometricGateViewInput = { phase: 'idle', session: 'authenticated', preference: 'enabled', hardware: 'ready', failsafeExpired: false, promptTimedOut: false, otherPromptInFlight: false, launchResolved: false };
const view = (input: Partial<BiometricGateViewInput>) => resolveBiometricGateView({ ...base, ...input });

describe('resolveBiometricGateView', () => {
  it('holds launch cover then secure recovery when preference or session remains unknown', () => {
    expect(view({ preference: 'checking' })).toBe('pending');
    expect(view({ session: 'unknown' })).toBe('pending');
    expect(view({ preference: 'unknown', failsafeExpired: true })).toBe('locked');
    expect(view({ session: 'unknown', preference: 'disabled', failsafeExpired: true })).toBe('locked');
  });
  it('preserves one splash before prompting; cancellation and timeout show locked recovery', () => {
    expect(view({})).toBe('prompting');
    expect(view({ phase: 'prompting' })).toBe('prompting');
    expect(view({ phase: 'failed' })).toBe('locked');
    expect(view({ phase: 'prompting', promptTimedOut: true })).toBe('locked');
    expect(view({ otherPromptInFlight: true })).toBe('locked');
  });
  it('known enabled never bypasses hardware/enrollment failure', () => {
    expect(view({ hardware: 'checking' })).toBe('pending');
    expect(view({ hardware: 'checking', failsafeExpired: true })).toBe('locked');
    expect(view({ hardware: 'unknown' })).toBe('locked');
    expect(view({ hardware: 'unavailable' })).toBe('locked');
  });
  it('opens only verified disabled, guest, current successful prompt, or previously resolved cold start', () => {
    expect(view({ phase: 'unlocked' })).toBe('open');
    expect(view({ preference: 'disabled', hardware: 'checking' })).toBe('open');
    expect(view({ session: 'guest', preference: 'unknown' })).toBe('open');
    expect(view({ launchResolved: true, session: 'authenticated' })).toBe('open');
  });
  it('settles launch only when open or secure recovery visible', () => {
    expect(isBiometricGateLaunchSettled('pending')).toBe(false);
    expect(isBiometricGateLaunchSettled('prompting')).toBe(false);
    expect(isBiometricGateLaunchSettled('locked')).toBe(true);
    expect(isBiometricGateLaunchSettled('open')).toBe(true);
  });
});
