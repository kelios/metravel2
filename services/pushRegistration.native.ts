import AsyncStorage from '@react-native-async-storage/async-storage';
import NetInfo from '@react-native-community/netinfo';

import { deletePushTokenApi } from '@/api/auth';
import { createPushTokenRegistration } from '@/api/pushTokenRegistration';
import { getVerifiedOwnerSession, subscribeVerifiedOwnerSession } from '@/utils/verifiedOwnerSession';
import { getSessionWriteMark } from '@/utils/authTokenStore';
import { getAuthTransitionRevision } from '@/utils/authTransition';
import {
  addPushTokenRotationListener,
  getPushNotificationToken,
  inspectNotificationPermission,
  isNotificationPermissionAllowed,
  requestNotificationPermission,
  type NotificationPermissionState,
} from '@/services/notifications';

const REGISTERED_TOKEN_KEY = 'pushRegistration.registeredToken';
const PENDING_TOKEN_KEY = 'pushRegistration.pendingToken';
const BACKOFF_MS = [5_000, 15_000, 60_000] as const;

export type PushRegistrationStatus = NotificationPermissionState | 'syncing' | 'offline';

export interface PushRegistrationResult {
  status: PushRegistrationStatus;
  permission: NotificationPermissionState;
  token: string | null;
  backendSynced: boolean;
}

type Listener = (result: PushRegistrationResult) => void;

const initialResult: PushRegistrationResult = {
  status: 'notDetermined',
  permission: 'notDetermined',
  token: null,
  backendSynced: false,
};

type Session = {
  key: string;
  register: ReturnType<typeof createPushTokenRegistration>;
  attempts: number;
  stopped: boolean;
  pending: string | null;
  timer?: ReturnType<typeof setTimeout>;
  inFlight?: Promise<PushRegistrationResult>;
  unsubscribe: () => void;
};

let currentResult = initialResult;
let active: Session | null = null;
const listeners = new Set<Listener>();
const cleanupTokens = new Set<string>();
let writes = Promise.resolve();

// Do not discard an old POST on session change. It may have been accepted even
// if the auth barrier subsequently rejects the response. Both the next owner
// and logout must wait for this write, not for an outstanding OS prompt.
function serializeWrite<T>(work: () => Promise<T>): Promise<T> {
  const operation = writes.then(work);
  writes = operation.then(() => undefined, () => undefined);
  return operation;
}

function publish(result: PushRegistrationResult): PushRegistrationResult {
  currentResult = result;
  listeners.forEach((listener) => listener(result));
  return result;
}

function current(session: Session): boolean {
  return active === session && getVerifiedOwnerSession() === session.key;
}

function stopTimer(session: Session) {
  if (session.timer !== undefined) clearTimeout(session.timer);
  session.timer = undefined;
}

function retire() {
  const previous = active;
  if (!previous) return;
  active = null;
  stopTimer(previous);
  previous.unsubscribe();
  publish(initialResult);
}

/** Activate only after a committed owner is visible outside the auth barrier. */
export function activatePushRegistrationSession(key = getVerifiedOwnerSession()): void {
  if (!key || key !== getVerifiedOwnerSession() || key === active?.key) return;
  retire();
  const session: Session = {
    key,
    register: createPushTokenRegistration(() => current(session)),
    attempts: 0,
    stopped: false,
    pending: null,
    unsubscribe: subscribeVerifiedOwnerSession(() => {
      if (active === session && !current(session)) retire();
    }),
  };
  active = session;
}

async function isDefinitelyOffline(): Promise<boolean> {
  try {
    const state = await NetInfo.fetch();
    return state.isConnected === false || state.isInternetReachable === false;
  } catch {
    return false;
  }
}

function schedule(session: Session, retryAfterMs: number) {
  const delay = BACKOFF_MS[session.attempts];
  if (delay === undefined || retryAfterMs > 2_147_483_647) {
    session.stopped = true;
    return;
  }
  session.attempts++;
  session.timer = setTimeout(() => {
    session.timer = undefined;
    if (current(session)) void runRegistration(session, 'timer');
  }, Math.max(delay, retryAfterMs));
}

type Cause = 'passive' | 'request' | 'manual' | 'timer' | 'rotation';

async function performRegistration(session: Session, cause: Cause, tokenOverride?: string): Promise<PushRegistrationResult> {
  const previous = currentResult;
  const inspectOnly = cause === 'passive' && previous.backendSynced;
  if (!inspectOnly) publish({ ...previous, backendSynced: false, status: 'syncing' });
  if (!current(session)) return initialResult;
  const permission = cause === 'request'
    ? await requestNotificationPermission()
    : await inspectNotificationPermission();
  if (!current(session)) return initialResult;
  if (!isNotificationPermissionAllowed(permission)) {
    session.pending = null;
    session.stopped = permission === 'unavailable';
    return publish({ status: permission, permission, token: null, backendSynced: false });
  }
  if (inspectOnly) {
    if (permission === previous.permission) return previous;
    return publish({ ...previous, permission, status: permission });
  }

  // Persisted pending tokens may predate this login. Use them only for DELETE.
  const token = tokenOverride ?? session.pending ?? await getPushNotificationToken();
  if (!current(session)) return initialResult;
  const offline = await isDefinitelyOffline();
  if (!current(session)) return initialResult;
  if (!token) {
    // Expo may need connectivity to issue a fresh token. Only a confirmed
    // outage should let the reconnect listener restart an empty lookup.
    session.stopped = !offline;
    return publish({ status: offline ? 'offline' : 'unavailable', permission, token: null, backendSynced: false });
  }
  return serializeWrite(async () => {
    if (!current(session)) return initialResult;
    session.pending = token;
    await AsyncStorage.setItem(PENDING_TOKEN_KEY, token).catch(() => undefined);
    if (!current(session)) return initialResult;
    if (offline) {
      return publish({ status: 'offline', permission, token, backendSynced: false });
    }

    cleanupTokens.add(token);
    const outcome = await session.register(token);
    if (!current(session)) return initialResult;
    if (outcome !== 'registered') {
      if (outcome === 'stopped') session.stopped = true;
      else schedule(session, outcome.retryAfterMs);
      return publish({ status: 'unavailable', permission, token, backendSynced: false });
    }

    await Promise.allSettled([
      AsyncStorage.setItem(REGISTERED_TOKEN_KEY, token),
      AsyncStorage.removeItem(PENDING_TOKEN_KEY),
    ]);
    if (!current(session)) return initialResult;
    session.pending = null;
    session.attempts = 0;
    return publish({ status: permission, permission, token, backendSynced: true });
  });
}

function runRegistration(session: Session | null, cause: Cause, tokenOverride?: string): Promise<PushRegistrationResult> {
  if (!session || !current(session)) return Promise.resolve(initialResult);
  if (session.inFlight) return session.inFlight;
  if (cause === 'passive' && (session.timer !== undefined || session.stopped)) return Promise.resolve(currentResult);
  if (cause === 'rotation') {
    if (!tokenOverride || tokenOverride === session.pending || tokenOverride === currentResult.token) {
      return Promise.resolve(currentResult);
    }
    // Rotate the pending token without bypassing Retry-After or reviving a stopped session.
    if (session.timer !== undefined || session.stopped) {
      session.pending = tokenOverride;
      return Promise.resolve(publish({ ...currentResult, token: tokenOverride }));
    }
  }
  if (cause === 'manual' || cause === 'request') {
    stopTimer(session);
    session.attempts = 0;
    session.stopped = false;
  }
  session.inFlight = performRegistration(session, cause, tokenOverride).catch(() => {
    if (!current(session)) return initialResult;
    session.stopped = true;
    return publish({ status: 'unavailable', permission: 'unavailable', token: null, backendSynced: false });
  }).finally(() => { session.inFlight = undefined; });
  return session.inFlight;
}

export function syncPushRegistration(): Promise<PushRegistrationResult> {
  return runRegistration(active, 'passive');
}

/** This user-action entry point alone may prompt. */
export async function requestAndRegisterPushNotifications(): Promise<PushRegistrationResult> {
  const session = active;
  if (!session || !current(session)) return initialResult;
  const joined = await session.inFlight;
  if (!current(session)) return initialResult;
  if (joined && joined.permission !== 'notDetermined') return joined;
  return runRegistration(session, 'request');
}

/** User-initiated retry, distinct from automatic network and foreground events. */
export function retryPendingPushRegistration(): Promise<PushRegistrationResult> {
  return runRegistration(active, 'manual');
}

/** Keep the latest rotated token even if it arrives during an earlier POST. */
export function startPushTokenRotationSync(
  isAuthenticated: () => boolean,
  onResult?: (result: PushRegistrationResult) => void,
): () => void {
  const session = active;
  if (!session) return () => undefined;
  let disposed = false;
  let draining: Promise<void> | null = null;
  let pending: string | null = null;
  const live = () => !disposed && current(session) && isAuthenticated();
  const removeListener = addPushTokenRotationListener(async (token) => {
    if (!live()) return;
    pending = token;
    if (!draining) {
      draining = (async () => {
        while (pending && live()) {
          const next = pending;
          pending = null;
          if (session.inFlight) await session.inFlight;
          if (!live()) return;
          const result = await runRegistration(session, 'rotation', next);
          if (live()) onResult?.(result);
        }
      })().finally(() => { draining = null; });
    }
    await draining;
  });
  return () => {
    disposed = true;
    pending = null;
    removeListener();
  };
}

/** Logout starts inside an auth transition, where a verified UI owner is
 * intentionally unavailable. Keep its exact revision through cleanup. */
export function unregisterPushBeforeLogout(): Promise<boolean> {
  const mark = getSessionWriteMark();
  const revision = getAuthTransitionRevision();
  const sameCredential = () => mark === getSessionWriteMark() && revision === getAuthTransitionRevision();
  retire();
  return serializeWrite(async () => {
    const keys = [REGISTERED_TOKEN_KEY, PENDING_TOKEN_KEY];
    const tokens = new Set(await Promise.all(keys.map(key => AsyncStorage.getItem(key).catch(() => null))));
    for (const token of cleanupTokens) tokens.add(token);

    let removed = true;
    for (const token of tokens) {
      if (!token) continue;
      if (!sameCredential()) return false;
      removed = (await deletePushTokenApi(token)) && removed;
    }
    if (!sameCredential()) return false;
    cleanupTokens.clear();
    await Promise.allSettled(keys.map(key => AsyncStorage.removeItem(key)));
    return removed && sameCredential();
  });
}

export function getPushRegistrationResult(): PushRegistrationResult {
  return currentResult;
}

export function subscribePushRegistration(listener: Listener): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function __resetPushRegistrationForTests(): void {
  listeners.clear();
  retire();
  cleanupTokens.clear();
  currentResult = initialResult;
}
