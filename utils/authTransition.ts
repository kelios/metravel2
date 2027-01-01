/** Non-secret session publication barrier. Credential writes and owner publication
 * are different events; neither by itself authorizes a captured command. */
let revision = 0;
let publicationRevision = 0;
let credentialRevision = 0;
// Only the first publication can be the cold-start probe. Any owner change
// or credential write, even one already completed, invalidates that window.
let startupCredentials: number | null = credentialRevision;
// Anonymous public reads survive failed re-verification of precisely the same
// session, not a successful proof or actual change of credentials/owner.
let publicReadRevision = 0;
let maskingUnavailableOwner = false;
let activeAuth: symbol | null = null;
let heldWrites = 0;
let uncertain = false;
let verificationUnavailable = false;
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
export const isInitialAuthVerification = (): boolean =>
    activeAuth !== null && startupCredentials === credentialRevision && heldWrites === 0 && !uncertain;
export const needsAuthIdentityProof = (): boolean => uncertain;
/** Only a failed identity probe opens the strictly anonymous public catalogue path. */
export const canReadPublicAsGuest = (): boolean => activeAuth === null && heldWrites === 0 && uncertain && verificationUnavailable;
export type AuthPublicationPermit = { readonly kind: 'owner-publication'; readonly token: symbol; readonly owner: string; readonly revision: number };
/** `verification` only proves the credentials already in use; `issuance` may replace them. */
export type AuthPublicationKind = 'issuance' | 'verification';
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
/** The barrier dropped the answer: the caller learned nothing and must not read it as "empty". */
export const isAuthTransitionAbort = (error: unknown): boolean =>
    (error as { authTransitionCanceled?: boolean } | null | undefined)?.authTransitionCanceled === true;

export const captureOrdinaryAuthTransport = () => {
    const revisionAtStart = getAuthTransitionRevision();
    return () => { if (isAuthTransitionBlocked() || revisionAtStart !== getAuthTransitionRevision()) throw authTransitionAbort(); };
};


/** Session-issuing operations must not race each other: browser cookie changes
 * cannot be undone by changing JS state. A concurrent UI attempt is rejected;
 * intentional logout may wait for the bounded in-flight issuance to settle. */
export function beginAuthPublication(kind: AuthPublicationKind = 'issuance') {
    if (activeAuth !== null) return null;
    if (kind !== 'verification') startupCredentials = null;
    if (kind === 'issuance') { credentialRevision++; publicReadRevision++; }
    let probeUnavailable = false;
    const token = Symbol('auth-publication');
    activeAuth = token;
    publicationRevision++;
    changed();
    return {
        isCurrent: () => activeAuth === token,
        markVerificationUnavailable: () => {
            if (kind === 'verification' && activeAuth === token) {
                startupCredentials = null;
                probeUnavailable = true;
            }
        },
        maskUnavailableOwner: (mask: () => void) => {
            // Exactly the synchronous raw-store masking following a failed proof.
            // Private scopes still observe noteAuthOwnerLeft's credential revision.
            if (kind !== 'verification' || !probeUnavailable || activeAuth !== token) { mask(); return; }
            const previous = maskingUnavailableOwner;
            maskingUnavailableOwner = true;
            try { mask(); } finally { maskingUnavailableOwner = previous; }
        },
        permit: (owner: string): AuthPublicationPermit => ({ kind: 'owner-publication', token, owner, revision }),
        finish: (proven: boolean) => {
            if (activeAuth !== token) return;
            // A read that started during issuance belongs to neither owner.
            if (kind === 'issuance') { credentialRevision++; publicReadRevision++; }
            else if (proven || !probeUnavailable) publicReadRevision++;
            activeAuth = null;
            startupCredentials = null;
            publicationRevision++;
            uncertain = !proven;
            verificationUnavailable = !proven && probeUnavailable && kind === 'verification';
            changed();
            const pending = waiters;
            waiters = [];
            pending.forEach(resolve => resolve());
        },
    };
}

export const waitForAuthPublication = (): Promise<void> => activeAuth === null
    ? Promise.resolve() : new Promise(resolve => waiters.push(resolve));

/** A known owner left: signed out, or replaced by a sign-in in a neighbouring tab, which only
 * a verification can find. A read started for that owner must not run again for the next one. */
export const noteAuthOwnerLeft = (): void => {
    credentialRevision++;
    if (!maskingUnavailableOwner) publicReadRevision++;
};

const MAX_VERIFICATION_RERUNS = 3;

/** #5435: a start-up check drops every read already in flight, and a screen that does not
 * retry showed that as a failed load. Such a read runs again once the check settles, but
 * only while credentials stay the same: a cancellation caused by sign-in, sign-out or token
 * rotation still reaches the caller. Reads only; a command must never be replayed. */
export async function readThroughAuthVerification<T>(read: () => Promise<T> | T, isAborted: () => boolean = () => false): Promise<T> {
    const credentials = credentialRevision;
    for (let rerun = 0; ; rerun++) {
        try {
            return await read();
        } catch (error) {
            if (!isAuthTransitionAbort(error) || rerun >= MAX_VERIFICATION_RERUNS) throw error;
            // A coalesced follow-up check may open before this waiter resumes.
            do { await waitForAuthPublication(); } while (isAuthPublicationInProgress());
            if (credentials !== credentialRevision || isAuthTransitionBlocked() || isAborted()) throw error;
        }
    }
}

/** Explicitly public reads may use a credential-free response after a failed proof.
 * Do not replay a command, a true abort, or an answer crossing a newer auth epoch. */
export async function readPublicThroughAuthVerification<T>(read: () => Promise<T>, guestRead: () => Promise<T>, isAborted: () => boolean = () => false): Promise<T> {
    const publicRevisionAtStart = publicReadRevision;
    const guest = async (): Promise<T> => {
        if (isAborted() || !canReadPublicAsGuest()) throw authTransitionAbort();
        const result = await guestRead();
        // A slow guest catalogue may span the next background verification.
        // It still has no credentials; accept it if that same session remains
        // unverified. A successful proof, issuance, sign-out or write cancels it.
        while (isAuthPublicationInProgress()) {
            if (isAborted() || publicRevisionAtStart !== publicReadRevision) throw authTransitionAbort();
            await waitForAuthPublication();
        }
        if (isAborted() || publicRevisionAtStart !== publicReadRevision || !canReadPublicAsGuest()) throw authTransitionAbort();
        return result;
    };
    if (canReadPublicAsGuest()) return guest();
    try {
        return await readThroughAuthVerification(read, isAborted);
    } catch (error) {
        if (!isAuthTransitionAbort(error) || !canReadPublicAsGuest() || isAborted() || publicRevisionAtStart !== publicReadRevision) throw error;
        return guest();
    }
}

/** A partial access/refresh write invalidates already captured and new scopes,
 * even while the on-disk write mark still has its previous value. */
export function holdAuthCredentialWrite() {
    credentialRevision++;
    publicReadRevision++;
    heldWrites++;
    verificationUnavailable = false;
    changed();
    let released = false;
    return (proven: boolean) => {
        if (released) return;
        released = true;
        credentialRevision++;
        publicReadRevision++;
        heldWrites--;
        if (!proven) uncertain = true;
        changed();
    };
}

export const resetAuthTransitionForTests = () => {
    activeAuth = null;
    startupCredentials = credentialRevision;
    heldWrites = 0;
    uncertain = false;
    verificationUnavailable = false;
    maskingUnavailableOwner = false;
    publicReadRevision++;
    waiters = [];
    publicationRevision++;
    changed();
};
