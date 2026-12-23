import { AppState } from 'react-native';
import { devLog } from '@/utils/logger';
import type { QueryNetworkState } from '@/utils/queryOnlineManager';
import { NetworkRecoveryController, type NativeNetworkRefreshResult } from './networkRecoveryController';
export type { NativeNetworkRefreshResult } from './networkRecoveryController';

interface NetInfoLike {
  fetch: () => Promise<QueryNetworkState>;
  /** Re-reads the native state and notifies every NetInfo subscriber (useNetworkStatus included). */
  refresh?: () => Promise<QueryNetworkState>;
  addEventListener: (listener: (state: QueryNetworkState) => void) => () => void;
}

type SetOnline = (online: boolean) => void;
let activeManualRefresh: (() => Promise<NativeNetworkRefreshResult>) | null = null;

/** A user gesture joins the same listener's single native refresh, never resets its retry budget. */
export function requestNativeNetworkRefresh(): Promise<NativeNetworkRefreshResult> {
  return activeManualRefresh?.() ?? Promise.resolve('unavailable');
}

const NETWORK_DIAGNOSTICS_TAG = '[NET-DIAG]';

/**
 * Opt-in NetInfo/AppState trace for device QA (OFFLINE-001, #603).
 * Enabled only by the bundle-time flag EXPO_PUBLIC_NETWORK_DIAGNOSTICS=1, so a
 * production build without the flag stays silent. Release bundles strip
 * console.info/warn (babel transform-remove-console keeps console.error), so the
 * release channel is console.error → logcat `E ReactNativeJS`; dev goes through
 * devLog and never opens LogBox. Payload is a fixed whitelist: no IP/SSID/details.
 */
function logNetworkDiagnostic(event: string, payload?: Record<string, unknown>): void {
  const flag = process.env.EXPO_PUBLIC_NETWORK_DIAGNOSTICS;
  if (flag !== '1' && flag !== 'true') return;
  const line = `${NETWORK_DIAGNOSTICS_TAG} ${event}${payload ? ` ${JSON.stringify(payload)}` : ''}`;
  if (__DEV__) {
    devLog(line);
    return;
  }
  console.error(line);
}

function readAppState(): string | null {
  // Test doubles and early native startup may not expose a string yet.
  const current = AppState.currentState;
  return typeof current === 'string' ? current : null;
}

/**
 * NetInfo → onlineManager on Android/iOS. A live process can miss the moment the
 * network comes back (Android per-uid background firewall, #603), so the state is
 * re-read on every return to `active` and on a bounded backoff while offline and
 * in the foreground. Online is decided only by an actual NetInfo answer through
 * `isOnline`; an explicit `isConnected=false` keeps requests paused.
 */
export function setupNativeQueryOnlineListener(
  setOnline: SetOnline,
  isOnline: (state: QueryNetworkState) => boolean,
): (() => void) | undefined {
  // Do not allow an offline native cold start to race NetInfo resolution.
  setOnline(false);

  let NetInfo: NetInfoLike;
  try {
    NetInfo = require('@react-native-community/netinfo') as NetInfoLike;
  } catch {
    setOnline(true);
    return undefined;
  }

  const controller = new NetworkRecoveryController({
    setOnline,
    isOnline,
    refresh: typeof NetInfo.refresh === 'function' ? () => NetInfo.refresh!() : undefined,
    schedule: (delayMs, callback) => {
      const timer = setTimeout(callback, delayMs);
      return () => clearTimeout(timer);
    },
    diagnostic: logNetworkDiagnostic,
  }, readAppState());

  let unsubscribeNetInfo: (() => void) | undefined;
  try {
    unsubscribeNetInfo = NetInfo.addEventListener((state) => controller.observe(state));
  } catch {
    controller.dispose();
    unsubscribeNetInfo?.();
    setOnline(true);
    return undefined;
  }

  // A working subscription may already have delivered an authoritative offline
  // event. A synchronously throwing initial fetch follows the same policy as
  // a rejected Promise; it must not tear down that listener or resume requests.
  try {
    void NetInfo.fetch().then((state) => controller.initialResult(state))
      .catch(() => controller.initialFailure());
  } catch {
    controller.initialFailure();
  }

  const appStateSubscription = AppState.addEventListener('change', (state) => controller.appStateChanged(state));
  const manualRefresh = () => controller.refresh('manual');
  activeManualRefresh = manualRefresh;

  return () => {
    controller.dispose();
    if (activeManualRefresh === manualRefresh) activeManualRefresh = null;
    unsubscribeNetInfo?.();
    appStateSubscription?.remove();
  };
}
