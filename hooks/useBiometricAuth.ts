// AND-17: Biometric preference and current OS enrollment are independent.
// A failed/hung protected read must not be interpreted as opted out (#5304).
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Platform } from 'react-native';
import { readSecureItem, setSecureItem, removeSecureItem, type SecureItemRead } from '@/utils/secureStorage';
import { getCatalogMatchScopeKey } from '@/utils/catalogMatchScope';
import { translate as i18nT } from '@/i18n';

const BIOMETRIC_ENABLED_KEY = 'biometric_auth_enabled';
const PROBE_TIMEOUT_MS = 3000;
export type BiometricPreference = 'checking' | 'unknown' | 'enabled' | 'disabled';
export type BiometricHardware = 'checking' | 'unknown' | 'ready' | 'unavailable';

interface BiometricAuthState {
  isAvailable: boolean;
  isEnrolled: boolean;
  isEnabled: boolean;
  preference: BiometricPreference;
  hardware: BiometricHardware;
  supportedTypes: number[];
}
interface UseBiometricAuthReturn extends BiometricAuthState {
  isChecking: boolean;
  enable: () => Promise<void>;
  disable: () => Promise<void>;
  authenticate: (promptMessage?: string) => Promise<boolean>;
  recheck: () => Promise<void>;
}
interface LocalAuthModule {
  hasHardwareAsync: () => Promise<boolean>;
  isEnrolledAsync: () => Promise<boolean>;
  supportedAuthenticationTypesAsync: () => Promise<number[]>;
  authenticateAsync: (options: {
    promptMessage: string;
    cancelLabel: string;
    disableDeviceFallback: boolean;
  }) => Promise<{ success: boolean }>;
}
let LocalAuth: LocalAuthModule | null = null;
if (Platform.OS !== 'web') {
  try { LocalAuth = require('expo-local-authentication') as LocalAuthModule; } catch { /* unavailable */ }
}
// All hook instances (cold-start gate and settings) share the single native OS
// prompt. A timeout in the overlay never releases this lease prematurely.
let activeOsPrompt = false;

function withinProbe<T>(run: () => Promise<T>): Promise<T | undefined> {
  return new Promise(resolve => {
    const timer = setTimeout(() => resolve(undefined), PROBE_TIMEOUT_MS);
    Promise.resolve().then(run).then(value => {
      clearTimeout(timer); resolve(value);
    }, () => { clearTimeout(timer); resolve(undefined); });
  });
}

export function resolveBiometricPreference(result?: SecureItemRead): Exclude<BiometricPreference, 'checking'> {
  if (!result || result.unavailable) return 'unknown';
  if (result.value === 'true') return 'enabled';
  if (result.value === null || result.value === 'false') return 'disabled';
  return 'unknown';
}

async function runOsPrompt(promptMessage: string, cancelLabel: string): Promise<boolean> {
  const localAuth = LocalAuth;
  const key = getCatalogMatchScopeKey();
  if (Platform.OS === 'web' || !localAuth || !key || activeOsPrompt) return false;
  activeOsPrompt = true;
  try {
    const result = await localAuth.authenticateAsync({ promptMessage, cancelLabel, disableDeviceFallback: false });
    return getCatalogMatchScopeKey() === key && Boolean(result.success);
  } catch { return false; }
  finally { activeOsPrompt = false; }
}

export function useBiometricAuth(): UseBiometricAuthReturn {
  const [state, setState] = useState<BiometricAuthState>({
    isAvailable: false, isEnrolled: false, isEnabled: false,
    preference: 'checking', hardware: 'checking', supportedTypes: [],
  });
  const mountedRef = useRef(true);
  const probeRef = useRef(0);
  const preferenceWriteRef = useRef(false);
  const recheck = useCallback(async () => {
    if (!mountedRef.current || preferenceWriteRef.current) return;
    const version = ++probeRef.current;
    const active = () => mountedRef.current && version === probeRef.current;
    if (Platform.OS === 'web') {
      setState(prev => ({ ...prev, preference: 'disabled', hardware: 'unavailable' }));
      return;
    }
    setState(prev => ({ ...prev, preference: 'checking', hardware: 'checking' }));
    // Publish the protected preference as soon as it settles, regardless of
    // delayed or inaccessible hardware/enrollment APIs. Never infer absence
    // from a missing module, timeout, malformed value or Keychain error.
    const preference = withinProbe(() => readSecureItem(BIOMETRIC_ENABLED_KEY)).then(result => {
      if (!active()) return;
      const status = resolveBiometricPreference(result);
      setState(prev => ({ ...prev, preference: status,
        isEnabled: status === 'enabled' ? true : status === 'disabled' ? false : prev.isEnabled }));
    });
    const localAuth = LocalAuth;
    const hardware = localAuth ? withinProbe(() => Promise.all([
      localAuth.hasHardwareAsync(), localAuth.isEnrolledAsync(),
    ])).then(result => {
      if (!active()) return;
      if (!result) {
        setState(prev => ({ ...prev, hardware: 'unknown', isAvailable: false, isEnrolled: false, supportedTypes: [] }));
        return;
      }
      const [available, enrolled] = result;
      setState(prev => ({ ...prev, hardware: available && enrolled ? 'ready' : 'unavailable',
        isAvailable: Boolean(available), isEnrolled: Boolean(enrolled) }));
    }) : Promise.resolve().then(() => {
      if (active()) setState(prev => ({ ...prev, hardware: 'unavailable', isAvailable: false, isEnrolled: false, supportedTypes: [] }));
    });
    // Supported type labels are informational; their failure must not block an
    // otherwise ready hardware/enrollment decision.
    const types = localAuth ? withinProbe(() => localAuth.supportedAuthenticationTypesAsync()).then(result => {
      if (active()) setState(prev => ({ ...prev, supportedTypes: result ?? [] }));
    }) : Promise.resolve();
    await Promise.all([preference, hardware, types]);
  }, []);

  const retireProbe = useCallback(() => { mountedRef.current = false; ++probeRef.current; }, []);
  useEffect(() => {
    mountedRef.current = true;
    void recheck();
    if (Platform.OS === 'web') return retireProbe;
    // #4528: Enrollment may change in system settings while the app is away.
    // Opening/closing the OS authentication dialog is not a new enrollment
    // event and must not interrupt that prompt with another probe.
    let last = AppState.currentState;
    const subscription = AppState.addEventListener('change', next => {
      const returned = next === 'active' && last !== 'active';
      last = next;
      if (returned && !activeOsPrompt) void recheck();
    });
    return () => { retireProbe(); subscription?.remove?.(); };
  }, [recheck, retireProbe]);

  const enable = useCallback(async () => {
    const key = getCatalogMatchScopeKey();
    if (!key || Platform.OS === 'web' || !LocalAuth || preferenceWriteRef.current || activeOsPrompt) return;
    preferenceWriteRef.current = true;
    ++probeRef.current;
    try {
      const ok = await runOsPrompt(i18nT('shared:hooks.useBiometricAuth.podtverdite_dlya_vklyucheniya_biometrii_48c83745'), i18nT('common:action.cancel'));
      if (!ok || getCatalogMatchScopeKey() !== key || !mountedRef.current) return;
      await setSecureItem(BIOMETRIC_ENABLED_KEY, 'true');
      if (mountedRef.current && getCatalogMatchScopeKey() === key) setState(prev => ({ ...prev, preference: 'enabled', isEnabled: true }));
    } catch { /* explicit preference unchanged on error */ }
    finally { preferenceWriteRef.current = false; if (mountedRef.current) void recheck(); }
  }, [recheck]);

  const disable = useCallback(async () => {
    const key = getCatalogMatchScopeKey();
    if (!key || Platform.OS === 'web' || preferenceWriteRef.current || activeOsPrompt) return;
    preferenceWriteRef.current = true;
    ++probeRef.current;
    try {
      if (getCatalogMatchScopeKey() !== key) return;
      await removeSecureItem(BIOMETRIC_ENABLED_KEY);
      if (mountedRef.current && getCatalogMatchScopeKey() === key) setState(prev => ({ ...prev, preference: 'disabled', isEnabled: false }));
    } catch { /* explicit preference unchanged on error */ }
    finally { preferenceWriteRef.current = false; if (mountedRef.current) void recheck(); }
  }, [recheck]);

  const authenticate = useCallback((promptMessage = i18nT('shared:hooks.useBiometricAuth.voydite_s_pomoschyu_biometrii_a0567b85')) =>
    runOsPrompt(promptMessage, i18nT('shared:hooks.useBiometricAuth.ispolzovat_parol_0a348a29')), []);

  return { ...state,
    isChecking: state.preference === 'checking' || state.preference === 'unknown' || state.hardware === 'checking',
    enable, disable, authenticate, recheck,
  };
}
