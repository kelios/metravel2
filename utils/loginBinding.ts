import { shouldUseStoredAuthToken } from '@/utils/authPlatform';

export type LoginBinding = Readonly<{ owner: string; loginId: string; proof?: string }>;
const installationKey = 'metravel.installation.v1';
const bindingKey = 'metravel.login.v1';
const candidates = new WeakMap<object, LoginBinding>();
export const isLoginId = (id: unknown): id is string =>
    typeof id === 'string' && /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(id);

export function rememberIssuance(source: object, value: LoginBinding) {
    candidates.set(source, value);
}

export function takeIssuance(source?: object) {
    if (!source) return;
    const value = candidates.get(source);
    candidates.delete(source);
    return value;
}

// No development fallback, read-error-as-absence, or emulated deletion.
// The browser never receives an installation key or a proof in JS.
function vault() {
    if (!shouldUseStoredAuthToken()) throw unavailable();
    return require('expo-secure-store') as typeof import('expo-secure-store');
}
const unavailable = () => new Error('Login recovery unavailable');
export const readInstallation = () => vault().getItemAsync(installationKey);
export async function writeInstallation(value: string) {
    if (!value) throw unavailable();
    await vault().setItemAsync(installationKey, value);
    if (await readInstallation() !== value) throw unavailable();
}

export async function withLoginLock<T>(work: (locked: boolean) => Promise<T>): Promise<T> {
    if (shouldUseStoredAuthToken()) return work(true);
    let started = false;
    try {
        return await navigator.locks.request(bindingKey, () => {
            started = true;
            return work(true);
        });
    } catch (error) {
        if (started) throw error; // Never send the issuance a second time.
        return work(false);
    }
}

export function browserBindingSnapshot(): string | null {
    return window.localStorage.getItem(bindingKey);
}

export async function readBinding(): Promise<LoginBinding | null> {
    const native = shouldUseStoredAuthToken();
    const raw = native ? await vault().getItemAsync(bindingKey) : browserBindingSnapshot();
    if (raw === null) return null;
    const value = JSON.parse(raw) as LoginBinding;
    if (typeof value?.owner !== 'string' || !/^[1-9]\d*$/.test(value.owner) || !isLoginId(value.loginId)
        || (native ? typeof value.proof !== 'string' || !value.proof : value.proof !== undefined)) throw unavailable();
    return value;
}

// A quota error or an unavailable Web Lock leaves no reliable local
// mirror. Never interpret a missing value in that state as legacy logout.
let unmirrored: { snapshot: string | null | undefined; binding: LoginBinding | null } | undefined;

function logoutSnapshot() {
    try { return browserBindingSnapshot(); } catch { return undefined; }
}

export function noteUnmirroredLogin(value: LoginBinding | null) {
    closeLoginRecovery();
    unmirrored = { snapshot: logoutSnapshot(), binding: value };
    notifyOtherTabs();
}

// A fresh explicit logout may run after a reload with an intact but stale
// mirror. Resolve its cookie target once, then pin it across retries. The
// server re-checks that exact target on POST. This never updates recovery.
export function captureLogoutTarget() {
    closeLoginRecovery();
    if (shouldUseStoredAuthToken()) return { current: () => true, read: readBinding };
    const captured = logoutSnapshot();
    const hint = unmirrored;
    const stamp = generation;
    let pinned: LoginBinding | null | undefined;
    const current = () => captured === logoutSnapshot() && hint === unmirrored && stamp === generation;
    async function read(lookup: () => Promise<LoginBinding | null>) {
        if (!current() || (hint && hint.snapshot !== captured)) throw unavailable();
        if (pinned !== undefined) return pinned;
        const actual = hint?.binding ?? await lookup();
        if (!current() || (hint?.binding === null && actual !== null)) throw unavailable();
        pinned = actual;
        return actual;
    }
    return { current, read };
}
export type LogoutTarget = ReturnType<typeof captureLogoutTarget>;

let closed = false;
let generation = 0;
const listeners = new Set<() => void>();
function invalidate() {
    generation++;
    for (const listener of [...listeners]) {
        try { listener(); } catch { /* observers do not own credentials */ }
    }
}
export function closeLoginRecovery() {
    closed = true;
    invalidate();
}
export const recoveryGeneration = () => closed ? null : generation;
let channel: BroadcastChannel | undefined;
// Set-Cookie is processed at headers. Do not wait for a readable JSON body.
// During logout preserve the local stamp for the exact pending retry.
export function notifyCookieChange(issuing: boolean) {
    if (issuing) {
        closeLoginRecovery();
        unmirrored = undefined;
    }
    notifyOtherTabs();
}

function notifyOtherTabs() {
    // No login information crosses tabs. A successful issuance may have
    // replaced the HttpOnly cookie even if the local mirror write failed.
    try {
        const sender = new BroadcastChannel(bindingKey);
        sender.postMessage('changed');
        sender.close();
    } catch { /* storage events still invalidate mirrors on older browsers */ }
}
function storageChanged(event: StorageEvent) {
    if (event.key === null || event.key === bindingKey) invalidate();
}
export function subscribeLoginBinding(listener: () => void) {
    if (listeners.size === 0 && !shouldUseStoredAuthToken() && typeof window !== 'undefined') {
        window.addEventListener('storage', storageChanged);
        try {
            channel = new BroadcastChannel(bindingKey);
            channel.onmessage = invalidate;
        } catch { /* unsupported */ }
    }
    listeners.add(listener);
    return () => {
        listeners.delete(listener);
        if (!listeners.size && typeof window !== 'undefined') {
            window.removeEventListener?.('storage', storageChanged);
            channel?.close();
            channel = undefined;
        }
    };
}

// Caller owns the native credential queue or the browser lock.
export async function writeBinding(value: LoginBinding | null) {
    closeLoginRecovery();
    if (shouldUseStoredAuthToken()) {
        if (value) {
            if (!value.proof) throw unavailable();
            await vault().setItemAsync(bindingKey, JSON.stringify(value));
        } else {
            await vault().deleteItemAsync(bindingKey);
        }
    } else {
        noteUnmirroredLogin(value);
        if (value) window.localStorage.setItem(bindingKey, JSON.stringify({ owner: value.owner, loginId: value.loginId }));
        else window.localStorage.removeItem(bindingKey);
    }
    const actual = await readBinding();
    if (actual?.owner !== value?.owner || actual?.loginId !== value?.loginId || actual?.proof !== value?.proof) throw unavailable();
    if (!shouldUseStoredAuthToken()) unmirrored = undefined;
    if (value) {
        closed = false;
        invalidate();
    }
}
