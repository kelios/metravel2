// Cold-start decision: verified guest or consciously disabled preference opens;
// unknown keychain, unavailable enrollment or unresolved prompt never opens.
import type { BiometricHardware, BiometricPreference } from '@/hooks/useBiometricAuth';

export type BiometricGatePhase = 'idle' | 'prompting' | 'unlocked' | 'failed';
export type BiometricGateView = 'pending' | 'prompting' | 'locked' | 'open';
export type BiometricGateSession = 'unknown' | 'guest' | 'authenticated';
export interface BiometricGateViewInput {
  phase: BiometricGatePhase;
  session: BiometricGateSession;
  preference: BiometricPreference;
  hardware: BiometricHardware;
  failsafeExpired: boolean;
  promptTimedOut: boolean;
  otherPromptInFlight: boolean;
  launchResolved: boolean;
}
export function resolveBiometricGateView(input: BiometricGateViewInput): BiometricGateView {
  const { phase, session, preference, hardware, failsafeExpired, promptTimedOut, otherPromptInFlight, launchResolved } = input;
  // #2142: after a safely resolved cold start, ordinary later sign-in does not
  // prompt again. Foreground re-lock is a separate, deferred feature (#4527).
  if (launchResolved || session === 'guest') return 'open';
  if (session === 'unknown' || preference === 'checking' || preference === 'unknown') return failsafeExpired ? 'locked' : 'pending';
  if (preference === 'disabled') return 'open';
  if (phase === 'unlocked') return 'open';
  if (phase === 'failed' || promptTimedOut || otherPromptInFlight) return 'locked';
  if (hardware !== 'ready') return hardware === 'checking' && !failsafeExpired ? 'pending' : 'locked';
  return 'prompting';
}
export function isBiometricGateLaunchSettled(view: BiometricGateView): boolean {
  return view === 'open' || view === 'locked';
}
