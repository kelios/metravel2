/** Non-secret session publication barrier. Credential writes and owner publication
 * are different events; neither by itself authorizes a captured command. */
let revision = 0;
let publicationRevision = 0;
let activeAuth: symbol | null = null;
let heldWrites = 0;
let uncertain = false;
let waiters: Array<() => void> = [];
const listeners = new Set<() => void>();

const changed = () => {
    revision++;
    for (const listener of [...listeners]) {
        try { listener(); } catch { /* observers cannot alter auth outcome */ }
    }
};

export const getAuthPublicationRevision = (): number => publicationRevision;
export const getAuthTransitionRevision = (): number => revision;
export const subscribeAuthTransition = (listener: () => void): (() => void) => {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
};
export const isAuthTransitionBlocked = (): boolean => activeAuth !== null || heldWrites > 0 || uncertain;
export const isAuthPublicationInProgress = (): boolean => activeAuth !== null;
export const needsAuthIdentityProof = (): boolean => uncertain;
export type AuthPublicationPermit = { readonly kind: 'owner-publication'; readonly token: symbol; readonly owner: string; readonly revision: number };
export type AuthRequestPurpose = 'issuance' | 'identity-proof' | 'logout-cleanup' | AuthPublicationPermit;

/** A narrow internal capability, never serialized as a request field. Only
 * issuance, the authoritative identity probe, logout cleanup, and a verified
 * newly issued owner's profile/consent can use credentials during publication. */
export function allowsAuthTransitionRequest(purpose: AuthRequestPurpose | undefined, url: string, method: string): boolean {
    if (!purpose || !activeAuth) return false;
    let path: string;
    try { path = new URL(url, 'https://local.invalid').pathname.replace(/^\/api(?=\/)/, ''); }
    catch { return false; }
    const verb = method.toUpperCase();
    if (purpose === 'identity-proof') return verb === 'GET' && path === '/user/me/';
    if (purpose === 'logout-cleanup') return (verb === 'POST' && path === '/user/logout/') || (verb === 'DELETE' && path === '/user/push-token/');
    if (purpose === 'issuance') return verb === 'POST' && new Set([
        '/user/login/', '/user/google-login/', '/user/apple-login/', '/user/facebook-login/',
        '/user/facebook-login/complete/confirm/', '/user/confirm-registration/',
    ]).has(path);
    if (purpose.kind !== 'owner-publication' || purpose.token !== activeAuth || purpose.revision !== revision || heldWrites > 0) return false;
    return (verb === 'GET' && path === `/user/${encodeURIComponent(purpose.owner)}/profile/`) || (verb === 'POST' && path === '/user/consents/');
}

export const authTransitionAbort = () => Object.assign(new Error('Authentication transition canceled request'), { name: 'AbortError', authTransitionCanceled: true });

export const captureOrdinaryAuthTransport = () => {
    const revisionAtStart = getAuthTransitionRevision();
    return () => { if (isAuthTransitionBlocked() || revisionAtStart !== getAuthTransitionRevision()) throw authTransitionAbort(); };
};


/** Session-issuing operations must not race each other: browser cookie changes
 * cannot be undone by changing JS state. A concurrent UI attempt is rejected;
 * intentional logout may wait for the bounded in-flight issuance to settle. */
export function beginAuthPublication() {
    if (activeAuth !== null) return null;
    const token = Symbol('auth-publication');
    activeAuth = token;
    publicationRevision++;
    changed();
    return {
        isCurrent: () => activeAuth === token,
        permit: (owner: string): AuthPublicationPermit => ({ kind: 'owner-publication', token, owner, revision }),
        finish: (proven: boolean) => {
            if (activeAuth !== token) return;
            activeAuth = null;
            publicationRevision++;
            uncertain = !proven;
            changed();
            const pending = waiters;
            waiters = [];
            pending.forEach(resolve => resolve());
        },
    };
}

export const waitForAuthPublication = (): Promise<void> => activeAuth === null
    ? Promise.resolve() : new Promise(resolve => waiters.push(resolve));

/** A partial access/refresh write invalidates already captured and new scopes,
 * even while the on-disk write mark still has its previous value. */
export function holdAuthCredentialWrite() {
    heldWrites++;
    changed();
    let released = false;
    return (proven: boolean) => {
        if (released) return;
        released = true;
        heldWrites--;
        if (!proven) uncertain = true;
        changed();
    };
}

export const resetAuthTransitionForTests = () => {
    activeAuth = null;
    heldWrites = 0;
    uncertain = false;
    waiters = [];
    publicationRevision++;
    changed();
};
