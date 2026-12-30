// stores/authStore.ts
// Zustand-стор для аутентификации. Содержит всё состояние и действия,
// ранее находившиеся в AuthContext. AuthProvider остаётся тонким фасадом
// для инициализации и регистрации invalidation handler.

import { Platform } from 'react-native';
import { create } from 'zustand';
import { offerLogoutRetry, retireLogin } from '@/stores/authLogout';
import { captureLogoutTarget, type LogoutTarget } from '@/utils/loginBinding';
import {
    clearSessionTokens,
    getSessionWriteMark,
    persistSessionTokens,
} from '@/utils/authTokenStore';
import { setStorageBatch, removeStorageBatch } from '@/utils/storageBatch';
import { getActiveQueryClient } from '@/api/activeQueryClient';
import { refreshQuestsCatalogIdentity } from '@/api/questsCatalogInvalidation';
import { dropQueryCacheForIdentityChange } from '@/api/identityQueryCache';
import { queryKeys } from '@/api/queryKeys';
import type { UserProfileDto } from '@/api/user';
import type { AppleAuthResult } from '@/api/appleAuth';
import type { FacebookAuthResult } from '@/api/auth';
import type { SocialSessionPayload } from '@/api/authShared';
import {
    authFailure,
    authFailureFromError,
    type AuthFailure,
    type AuthFailureReason,
    type AuthOutcome,
} from '@/utils/authFailure';
import { normalizeAvatar } from '@/utils/mediaUrl';
import { normalizeProfileName, resolveProfileFullName } from '@/utils/profileName';
import { translate as i18nT } from '@/i18n'
import { showToast } from '@/utils/toast'
import { markSignedInBefore } from '@/utils/authNavigation'
import { beginAuthPublication, getAuthPublicationRevision, getAuthTransitionRevision, holdAuthCredentialWrite, isAuthPublicationInProgress, needsAuthIdentityProof, noteAuthOwnerLeft, resetAuthTransitionForTests, waitForAuthPublication, type AuthPublicationKind, type AuthPublicationPermit } from '@/utils/authTransition';
import { unregisterNativePushBeforeLogout } from '@/services/nativeLogoutPush'
import { createAuthRestore } from '@/stores/authRestore';
import { createVerifiedAuthStore } from '@/stores/authVerifiedFacade';
import { installAuthReminderRetirement } from '@/stores/authReminderRetirement';


const getAuthApi = async () => import('@/api/auth');
const getAppleAuthApi = async () => import('@/api/appleAuth');
const getUserApi = async () => import('@/api/user');

// Fetch the current user's profile through the mounted QueryClient so the request
// dedupes with useUserProfile (shared queryKey) and serves the cache when fresh.
// Falls back to a direct fetch if no client is mounted yet (early native boot).
const fetchUserProfileSafe = async (userId: string, permit?: AuthPublicationPermit): Promise<UserProfileDto | null> => {
    const [{ fetchUserProfile }, { ApiError }] = await Promise.all([
        getUserApi(),
        import('@/api/client'),
    ]);
    try {
        return await (permit ? fetchUserProfile(userId, permit) : fetchUserProfile(userId));
    } catch (e) {
        if (e instanceof ApiError && (e.status === 401 || e.status === 403)) {
            return null;
        }
        throw e;
    }
};

const fetchUserProfileViaCache = async (userId: string, permit?: AuthPublicationPermit): Promise<UserProfileDto | null> => {
    const client = getActiveQueryClient();
    if (!client) {
        return fetchUserProfileSafe(userId, permit);
    }
    return client.fetchQuery({
        queryKey: queryKeys.userProfile(userId),
        queryFn: () => fetchUserProfileSafe(userId, permit),
        staleTime: 5 * 60 * 1000,
    });
};

const resolveAuthDisplayName = (
    profile: UserProfileDto | null | undefined,
    fallbackName?: unknown,
    fallbackEmail?: unknown,
): string => {
    const profileName = resolveProfileFullName(profile);
    const safeFallbackName = normalizeProfileName(fallbackName);
    return profileName || safeFallbackName || String(fallbackEmail ?? '').trim();
};

// Roll back credentials persisted during an in-flight login that lost the
// epoch race. Two different events bump `authEpoch`, and they need opposite
// handling here:
//   • logout/invalidate — the session is gone (`isAuthenticated === false`), so
//     our half-written tokens+storage must be scrubbed or they'd silently
//     re-authenticate on next launch (the original reason this rollback exists).
//   • a successful email confirmation (#1462) — `confirmAccount` already persisted
//     the NEW session under these exact same keys before bumping the epoch. Scrubbing
//     then would wipe a live session: the store stays authenticated while disk empties,
//     and the next reload drops the user to guest (#1469).
// The current store state discriminates the two: only invalidate leaves
// `isAuthenticated === false`. When a session is authenticated, the disk creds
// belong to that winning session, so leave both tokens and storage untouched.
// On web (the reported surface) this is exact — storageBatch writes localStorage
// synchronously, so the confirm inside this login's post-write yield is always the
// last writer. The native token half is no longer left to this discriminator either:
// writes go through the serialized chokepoint in `@/utils/authTokenStore`, which
// keeps the pair whole and drops a superseded login's write outright (#1545).
const rollbackPersistedCredentials = async (expectedMark: number): Promise<void> => {
    const publication = getAuthPublicationRevision();
    const current = () => !rawAuthStore.getState().isAuthenticated &&
        getSessionWriteMark() === expectedMark && publication === getAuthPublicationRevision();
    if (!current()) return;
    try {
        const cleared = await clearSessionTokens(current);
        if (cleared && !rawAuthStore.getState().isAuthenticated && publication === getAuthPublicationRevision()) {
            await removeStorageBatch(['userName', 'isSuperuser', 'userId', 'userAvatar']);
        }
    } catch { /* uncertain credentials keep the publication barrier closed */ }
};

// Формы состояния/экшенов и INITIAL_AUTH_STATE вынесены в лист-модуль
// `@/stores/authState` (без рантайм-зависимостей), чтобы потребители типов и
// начального состояния не тянули тяжёлый store и не создавали цикл импорта.
// Ре-экспортируем для обратной совместимости существующих импортов из этого файла.
import { INITIAL_AUTH_STATE, type AuthStore } from '@/stores/authState';

export type { AuthState, AuthStore } from '@/stores/authState';

// Epoch counter to guard against races where an in-flight auth check
// finishes after logout and re-applies stale authenticated state.
let authEpoch = 0;
// Presentation hint only. Successful guest sign-in (including registration)
// can offer a one-time action. Background restoration never sets this hint.
let guestSignInEpoch: number | undefined;
export const takeGuestSignInHint = (owner: string): boolean => {
    if (guestSignInEpoch !== authEpoch || useAuthStore.getState().userId !== owner) return false;
    guestSignInEpoch = undefined;
    return true;
};

/** Non-secret generation for session-scoped asynchronous reads and presentation. */
export const getAuthSessionGeneration = (): number => authEpoch + getAuthTransitionRevision();
let identityCleanupTail: Promise<void> = Promise.resolve();
const queueIdentityCleanup = () => {
    identityCleanupTail = identityCleanupTail.then(async () => {
        await removeStorageBatch(['userName', 'isSuperuser', 'userId', 'userAvatar']);
    }).catch(() => undefined);
    return identityCleanupTail;
};
const waitIdentityCleanup = async () => {
    // Never let an earlier fire-and-forget invalidation erase newly persisted
    // metadata after the next issuance has already begun.
    let pending: Promise<void>;
    do { pending = identityCleanupTail; await pending; } while (pending !== identityCleanupTail);
};
let logoutCredentialsReady: Promise<void> | undefined;
let catalogIdentityVersion = 0;
// #1829: был ли в этом процессе вошедший пользователь. Отличает холодный старт
// (сбрасывать нечего) от входа следующего пользователя после чужого выхода.
let sessionHadIdentity = false;

// #1944: вход проиграл гонку (logout или чужая запись сессии во время запроса).
// Сервер тут ни при чём, поэтому причина `unknown`, а не `rejected`: писать
// пользователю «неверный пароль» в этой ветке было бы враньём.
const signInInterrupted = (): AuthFailure => authFailure('unknown', i18nT('errorsStatic:api.auth.signInFailed'));

/** Failed/ambiguous issuing requests may have replaced credentials before their
 * response was decoded. Only the actual private principal can reopen a scope.
 * If proof is unavailable, the barrier remains closed until a new explicit sign-in. */
export const provePublishedAuthIdentity = async (current: () => boolean): Promise<boolean> => {
    try {
        const epoch = authEpoch;
        const writeMark = getSessionWriteMark();
        const revision = getAuthTransitionRevision();
        const { fetchAuthSessionIdentityApi } = await getAuthApi();
        const actual = await fetchAuthSessionIdentityApi();
        if (!current() || epoch !== authEpoch || writeMark !== getSessionWriteMark() || revision !== getAuthTransitionRevision()) return false;
        const state = rawAuthStore.getState();
        const expected = state.isAuthenticated ? state.userId : null;
        if (actual === expected) return true;
        // Metadata can never be used to claim another actual session. Leave the
        // barrier uncertain; require explicit login rather than adopting it.
        if (state.isAuthenticated) state.invalidateAuthState();
        return false;
    } catch { return false; }
};

const verifyIssuedOwner = async (owner: string, epoch: number, mark: number): Promise<boolean> => {
    // Native issuance writes the exact returned token pair. Browser cookies
    // are ambient: even a successful response body does not prove Set-Cookie
    // was installed (or that a second tab left it unchanged).
    if (Platform.OS === 'web' || needsAuthIdentityProof()) {
        const revision = getAuthTransitionRevision();
        const { fetchAuthSessionIdentityApi } = await getAuthApi();
        if (await fetchAuthSessionIdentityApi() !== owner || revision !== getAuthTransitionRevision()) return false;
    }
    return authEpoch === epoch && getSessionWriteMark() === mark;
};

export const beginAccountConfirmationPublication = () => {
    const lease = beginAuthPublication();
    if (!lease) return null;
    const guest = !rawAuthStore.getState().isAuthenticated;
    const epoch = ++authEpoch;
    let settling: Promise<boolean> | undefined;
    return {
        isCurrent: () => lease.isCurrent() && authEpoch === epoch,
        prepare: waitIdentityCleanup,
        finish: (published: boolean): Promise<boolean> => settling ??= (async () => {
            // applyConfirmedAccountSession deliberately increments epoch once.
            const publishedCurrent = published && lease.isCurrent() && authEpoch === epoch + 1 && !needsAuthIdentityProof();
            const proven = publishedCurrent || await provePublishedAuthIdentity(lease.isCurrent);
            await waitIdentityCleanup();
            if (guest && proven && published && authEpoch === epoch + 1) guestSignInEpoch = authEpoch;
            lease.finish(proven);
            return proven && published && authEpoch === epoch + 1;
        })(),
    };
};

const rawAuthStore = create<AuthStore>((set, get) => {
    // Общий финиш нативного социального входа (Google/Facebook/Apple): токены в
    // SecureStore, профиль, единое состояние. Любой проигрыш epoch-гонке —
    // logout, прилетевший во время входа, — откатывает уже записанные креды,
    // поэтому частичная сессия на диске не остаётся. (#923/#810, IOS-05)
    const applySocialSession = async (
        userData: SocialSessionPayload,
        epochAtStart: number,
        writeMarkAtStart: number,
        publication: NonNullable<ReturnType<typeof beginAuthPublication>>,
    ): Promise<boolean> => {
        if (epochAtStart !== authEpoch) return false;

        // `superseded` — пока шёл соц-вход, свои креды на диск положила другая
        // сессия (подтверждение почты). Дописывать поверх нечего: отказываемся,
        // не трогая чужую пару. (#1545)
        const persisted = await persistSessionTokens(userData.token, userData.refresh, {
            source: userData, expectedMark: writeMarkAtStart,
            isCurrent: () => epochAtStart === authEpoch,
        });
        if (persisted === 'superseded') return false;
        const persistedMark = getSessionWriteMark();
        if (!(await verifyIssuedOwner(String(userData.id), epochAtStart, persistedMark))) return false;

        let profile: UserProfileDto | null = null;
        try {
            const { fetchUserProfile } = await getUserApi();
            profile = await fetchUserProfile(String(userData.id), publication.permit(String(userData.id)));
        } catch (e) {
            if (__DEV__) {
                console.warn('Не удалось загрузить профиль пользователя:', e);
            }
        }

        if (epochAtStart !== authEpoch || getSessionWriteMark() !== persistedMark) {
            await rollbackPersistedCredentials(persistedMark);
            return false;
        }

        const displayName = resolveAuthDisplayName(profile, userData.name, userData.email);
        const avatar = normalizeAvatar(profile?.avatar);
        const items: Array<[string, string]> = [
            ['userId', String(userData.id)],
            ['userName', displayName],
            ['isSuperuser', userData.is_superuser ? 'true' : 'false'],
        ];
        if (avatar) items.push(['userAvatar', avatar]);

        await setStorageBatch(items);
        if (!avatar) await removeStorageBatch(['userAvatar']);

        if (epochAtStart !== authEpoch || getSessionWriteMark() !== persistedMark) {
            await rollbackPersistedCredentials(persistedMark);
            return false;
        }

        set((s) => ({
            isAuthenticated: true,
            userId: String(userData.id),
            username: displayName,
            isSuperuser: userData.is_superuser,
            userAvatar: avatar,
            authReady: true,
            profileRefreshToken: s.profileRefreshToken + 1,
            isPremium: profile?.is_premium ?? false,
        }));
        return true;
    };

    // Провайдеры с discriminated-результатом (Facebook, Apple) отличаются только
    // текстом отказа, поэтому маппинг общий.
    const finishSocialAuthentication = async (
        userData: SocialSessionPayload,
        epochAtStart: number,
        writeMarkAtStart: number,
        resolveFailureMessage: () => string,
        publication: NonNullable<ReturnType<typeof beginAuthPublication>>,
    ): Promise<
        | { status: 'authenticated'; user: SocialSessionPayload }
        | { status: 'error'; reason: AuthFailureReason; message: string }
    > => {
        const applied = await applySocialSession(userData, epochAtStart, writeMarkAtStart, publication);
        // Отказ здесь — всегда проигранная гонка сессий, а не ответ сервера (#1944).
        if (!applied) return { status: 'error', reason: 'unknown', message: resolveFailureMessage() };
        return { status: 'authenticated', user: userData };
    };

    const finishFacebookAuthentication = (
        userData: SocialSessionPayload,
        epochAtStart: number,
        writeMarkAtStart: number,
        publication: NonNullable<ReturnType<typeof beginAuthPublication>>,
    ): Promise<FacebookAuthResult> =>
        finishSocialAuthentication(userData, epochAtStart, writeMarkAtStart, () =>
            i18nT('errorsStatic:api.auth.facebookSignInFailed'), publication,
        );

    let logoutInFlight: Promise<boolean> | undefined;
    const performLogout = async (serverAlreadyRevoked: boolean, target: LogoutTarget, inlineFailure: boolean): Promise<boolean> => {
        const native = Platform.OS !== 'web';
        try {
            // Push-token DELETE must run while the native auth credential still
            // exists. The adapter is best-effort: a failed unregister never
            // blocks local logout, and it never reports fake success.
            if (native && !serverAlreadyRevoked) {
                await unregisterNativePushBeforeLogout();
            }
        } catch {
            // Logout must still clear the local session.
        }

        let releaseCatalogRefresh!: () => void;
        const credentialsReady = new Promise<void>((resolve) => { releaseCatalogRefresh = resolve; });
        logoutCredentialsReady = credentialsReady;
        // Mask the raw owner now so private caches and catalog fields retire
        // synchronously. A pending cleanup is not a settled guest.
        const previous = get();
        const epoch = authEpoch;
        if (native) set({ ...INITIAL_AUTH_STATE, authReady: false });
        const restorePendingOwner = () => {
            if (native && authEpoch === epoch && !get().authReady) set(previous);
        };
        try {
            const retired = await retireLogin(previous.userId, serverAlreadyRevoked, target,
                async () => (await getAuthApi()).logoutApi());
            if (!retired) {
                restorePendingOwner();
                // A failed web request can also prevent /me verification and
                // hide the account menu. Keep an explicit, session-bound retry.
                const generation = authEpoch;
                const mark = getSessionWriteMark();
                const sameAttempt = () => generation === authEpoch && mark === getSessionWriteMark()
                    && previous.userId === get().userId && target.current();
                if (!inlineFailure) void logoutInFlight?.then(() =>
                    offerLogoutRetry(sameAttempt, () => { void startLogout({}, target); }),
                ).catch(() => undefined);
                return false;
            }
            get().invalidateAuthState();
            await Promise.all([
                clearSessionTokens(),
                removeStorageBatch(['userName', 'isSuperuser', 'userId', 'userAvatar']),
            ]);
            return true;
        } catch {
            restorePendingOwner();
            void showToast({
                type: 'error',
                text1: i18nT('errorsStatic:unexpectedError'),
                position: 'bottom',
            });
            return false;
        } finally {
            if (logoutCredentialsReady === credentialsReady) logoutCredentialsReady = undefined;
            releaseCatalogRefresh();
        }
    };

    function startLogout(
        { serverAlreadyRevoked = false, inlineFailure = false }: Parameters<AuthStore['logout']>[0] = {},
        retryTarget?: LogoutTarget,
    ): Promise<boolean> {
        if (logoutInFlight) {
            if (!serverAlreadyRevoked) return logoutInFlight;
            // Account deletion already revoked the session. Finish local cleanup
            // even if a regular logout request failed while deletion was pending.
            return logoutInFlight.then((completed) =>
                completed || get().logout({ serverAlreadyRevoked: true }));
        }
        const target = retryTarget ?? captureLogoutTarget();
        const logoutHold = holdAuthCredentialWrite();
        // Cancel UI publication of a login already waiting for network/profile,
        // but do not race its Set-Cookie with logout's Set-Cookie.
        if (isAuthPublicationInProgress()) authEpoch += 1;
        logoutInFlight = (async () => {
            try {
                while (isAuthPublicationInProgress()) await waitForAuthPublication();
                return await runAuthPublication(() => performLogout(serverAlreadyRevoked, target, inlineFailure), result => result, () => false);
            } finally { logoutHold(true); }
        })().finally(() => { logoutInFlight = undefined; });
        return logoutInFlight;
    }

    async function runAuthPublication<T>(
        work: (publication: NonNullable<ReturnType<typeof beginAuthPublication>>) => Promise<T>, accepted: (result: T) => boolean, busy: () => T, kind: AuthPublicationKind = 'issuance',
    ): Promise<T> {
        const reconcileFailure = kind === 'issuance';
        const lease = beginAuthPublication(kind);
        if (!lease) return busy();
        // Stop any earlier boot/profile callback. Credentials and the new
        // Zustand owner will publish while the common scope is still closed.
        const guest = kind === 'issuance' && !get().isAuthenticated;
        const publicationEpoch = ++authEpoch;
        let proven = false;
        try {
            await waitIdentityCleanup();
            if (publicationEpoch !== authEpoch) {
                proven = await provePublishedAuthIdentity(lease.isCurrent);
                return busy();
            }
            const result = await work(lease);
            const completed = accepted(result);
            // A verification already performed exact principal proof.
            proven = completed && (!reconcileFailure || !needsAuthIdentityProof());
            if (!proven && reconcileFailure) proven = await provePublishedAuthIdentity(lease.isCurrent);
            if (guest && completed && proven && publicationEpoch === authEpoch && get().isAuthenticated) {
                guestSignInEpoch = publicationEpoch;
            }
            return completed && !proven ? busy() : result;
        } catch (error) {
            if (reconcileFailure) proven = await provePublishedAuthIdentity(lease.isCurrent);
            throw error;
        } finally {
            await waitIdentityCleanup();
            lease.finish(proven);
        }
    }

    return {
    // --- state ---
    ...INITIAL_AUTH_STATE,

    // --- setters ---
    // Только аватар: остальные поля личности пишутся атомарными действиями,
    // чтобы нельзя было завести «залогинен без userId» одним сеттером (#1470, см. AuthActions).
    setUserAvatar: (v) => set({ userAvatar: v }),
    triggerProfileRefresh: () => set((s) => ({ profileRefreshToken: s.profileRefreshToken + 1 })),

    // --- invalidate (used by api client on 401) ---
    invalidateAuthState: () => {
        authEpoch += 1;
        set({
            isAuthenticated: false,
            userId: null,
            username: '',
            isSuperuser: false,
            userAvatar: null,
            authReady: true,
            isPremium: false,
        });
        void queueIdentityCleanup();
    },

    // --- вход по подтверждению почты ---
    // Экран подтверждения аккаунта входит в сессию мимо `login`/`checkAuthentication`:
    // токены и storage пишет уже `confirmAccount`, а стору доставался только флаг
    // `isAuthenticated` — `userId` оставался `null` до следующей проверки авторизации.
    // В этом окне всё, что приложение сохраняет «на пользователя» (ключ прогресса
    // квеста, #1456), теряло владельца и на общем устройстве смешивалось между
    // аккаунтами. Ставим личность атомарно, одним набором. (#1462)
    applyConfirmedAccountSession: ({ userId, userName }) => {
        // Проверка авторизации, стартовавшая до подтверждения, читала storage ещё без
        // нового `userId`: без смены эпохи её поздний ответ разлогинил бы нас обратно.
        authEpoch += 1;
        set((s) => ({
            isAuthenticated: true,
            userId: String(userId),
            username: normalizeProfileName(userName),
            // Свежеподтверждённый аккаунт не наследует личность предыдущего: на общем
            // устройстве в сторе могли остаться его права, аватар и premium-флаг.
            isSuperuser: false,
            userAvatar: null,
            isPremium: false,
            authReady: true,
            profileRefreshToken: s.profileRefreshToken + 1,
        }));
    },

    // --- check stored auth on mount ---
    checkAuthentication: createAuthRestore({ set, get, getAuthEpoch: () => authEpoch, getAuthApi,
        fetchUserProfileViaCache, normalizeAvatar, runAuthPublication }),

    // --- login ---
    login: (email, password, termsVersion) => runAuthPublication<AuthOutcome>(async (publication) => {
        const epochAtStart = authEpoch;
        // Метка диска на момент старта входа: если пока шёл запрос свои креды
        // записала другая сессия (подтверждение почты), запись входа отбрасывается
        // вместо того, чтобы затереть половину чужой пары (#1545).
        const writeMarkAtStart = getSessionWriteMark();
        try {
            const { loginApi } = await getAuthApi();
            // #1944: причина отказа доходит до формы. Единственный источник текста —
            // слой api: стор не пересказывает отказ своими словами и не показывает Alert.
            const attempt = await loginApi(email, password);
            if (!attempt.ok) return attempt;
            const userData = attempt.user;
            if (epochAtStart !== authEpoch) return signInInterrupted();

            const persisted = await persistSessionTokens(userData.token, userData.refresh, {
                source: userData, expectedMark: writeMarkAtStart,
                isCurrent: () => epochAtStart === authEpoch,
            });
            if (persisted === 'superseded') return signInInterrupted();
            const persistedMark = getSessionWriteMark();
            if (!(await verifyIssuedOwner(String(userData.id), epochAtStart, persistedMark))) return signInInterrupted();

            let profile: UserProfileDto | null = null;
            try {
                const { fetchUserProfile } = await getUserApi();
                profile = await fetchUserProfile(String(userData.id), publication.permit(String(userData.id)));
            } catch (e) {
                if (__DEV__) {
                    console.warn('Не удалось загрузить профиль пользователя:', e);
                }
            }

            if (epochAtStart !== authEpoch || getSessionWriteMark() !== persistedMark) {
                await rollbackPersistedCredentials(persistedMark);
                return signInInterrupted();
            }

            const displayName = resolveAuthDisplayName(profile, userData.name, userData.email);
            const avatar = normalizeAvatar(profile?.avatar);

            const items: Array<[string, string]> = [
                ['userId', String(userData.id)],
                ['userName', displayName],
                ['isSuperuser', userData.is_superuser ? 'true' : 'false'],
            ];
            if (avatar) {
                items.push(['userAvatar', avatar]);
            }

            await setStorageBatch(items);
            if (!avatar) {
                await removeStorageBatch(['userAvatar']);
            }

            if (epochAtStart !== authEpoch || getSessionWriteMark() !== persistedMark) {
                await rollbackPersistedCredentials(persistedMark);
                return signInInterrupted();
            }

            // #2132: `/user/login/` не принимает `terms_version`, поэтому согласие,
            // отмеченное на форме, пишем сразу после входа и до публикации сессии —
            // иначе TermsReacceptGate успел бы спросить `/user/me/` раньше записи.
            // Сбой записи вход не валит: тот же гейт попросит согласие ещё раз.
            if (termsVersion) {
                try {
                    const { acceptTerms } = await import('@/api/consent');
                    await acceptTerms(termsVersion, publication.permit(String(userData.id)));
                } catch (e) {
                    if (__DEV__) console.warn('Не удалось записать согласие с условиями:', e);
                }
            }
            // Две записи согласия — тоже await: подтверждённый 401 или чужая сессия
            // за это время сдвигают epoch, и публиковать вход поверх них нельзя.
            if (epochAtStart !== authEpoch || getSessionWriteMark() !== persistedMark) {
                await rollbackPersistedCredentials(persistedMark);
                return signInInterrupted();
            }

            set((s) => ({
                isAuthenticated: true,
                userId: String(userData.id),
                username: displayName,
                isSuperuser: userData.is_superuser,
                userAvatar: avatar,
                authReady: true,
                profileRefreshToken: s.profileRefreshToken + 1,
                isPremium: profile?.is_premium ?? false,
            }));

            return { ok: true };
        } catch (error) {
            if (__DEV__) {
                console.error('Ошибка входа:', error);
            }
            return authFailureFromError(error, i18nT('errorsStatic:api.auth.signInFailed'));
        }
    }, result => result.ok, signInInterrupted),

    // --- login with Google ---
    loginWithGoogle: (credential, termsVersion) => runAuthPublication<AuthOutcome>(async (publication) => {
        const epochAtStart = authEpoch;
        const writeMarkAtStart = getSessionWriteMark();
        try {
            const { googleAuthApi } = await getAuthApi();
            const attempt = await googleAuthApi(credential, termsVersion);
            if (!attempt.ok) return attempt;
            const applied = await applySocialSession(attempt.user, epochAtStart, writeMarkAtStart, publication);
            return applied
                ? { ok: true }
                : authFailure('unknown', i18nT('errorsStatic:api.auth.googleSignInFailed'));
        } catch (error) {
            if (__DEV__) {
                console.error('Ошибка входа через Google:', error);
            }
            return authFailureFromError(error, i18nT('errorsStatic:api.auth.googleSignInFailed'));
        }
    }, result => result.ok, signInInterrupted),

    // --- login with Apple (IOS-05) ---
    loginWithApple: (credential, termsVersion) => runAuthPublication<AppleAuthResult>(async (publication) => {
        const epochAtStart = authEpoch;
        const writeMarkAtStart = getSessionWriteMark();
        try {
            const { appleAuthApi } = await getAppleAuthApi();
            const result = await appleAuthApi(credential, termsVersion);
            if (result.status !== 'authenticated') return result;
            return await finishSocialAuthentication(result.user, epochAtStart, writeMarkAtStart, () =>
                i18nT('errorsStatic:api.auth.appleSignInFailed'), publication,
            );
        } catch (error) {
            if (__DEV__) {
                console.error('Ошибка входа через Apple:', error);
            }
            const failure = authFailureFromError(error, i18nT('errorsStatic:api.auth.appleSignInFailed'));
            return { status: 'error', reason: failure.reason, message: failure.message };
        }
    }, result => result.status === 'authenticated', () => ({ status: 'error', reason: 'unknown', message: i18nT('errorsStatic:api.auth.appleSignInFailed') })),

    // --- login with Facebook ---
    loginWithFacebook: (credential, termsVersion) => runAuthPublication<FacebookAuthResult>(async (publication) => {
        const epochAtStart = authEpoch;
        const writeMarkAtStart = getSessionWriteMark();
        try {
            const { facebookAuthApi } = await getAuthApi();
            const result = await facebookAuthApi(credential, termsVersion);
            if (result.status !== 'authenticated') return result;
            return await finishFacebookAuthentication(result.user, epochAtStart, writeMarkAtStart, publication);
        } catch (error) {
            if (__DEV__) {
                console.error('Ошибка входа через Facebook:', error);
            }
            // Как и Apple/Google выше: причина отказа (network/server/rejected/unknown)
            // идёт через общую таксономию, а не голый текст «не удалось войти».
            const failure = authFailureFromError(error, i18nT('errorsStatic:api.auth.facebookSignInFailed'));
            return { status: 'error', reason: failure.reason, message: failure.message };
        }
    }, result => result.status === 'authenticated', () => ({ status: 'error', reason: 'unknown', message: i18nT('errorsStatic:api.auth.facebookSignInFailed') })),

    startFacebookEmailCompletion: async (completionHandle, email) => {
        try {
            const { startFacebookEmailCompletionApi } = await getAuthApi();
            return await startFacebookEmailCompletionApi(completionHandle, email);
        } catch (error) {
            if (__DEV__) {
                console.error('Ошибка запуска подтверждения email Facebook:', error);
            }
            const failure = authFailureFromError(error, i18nT('errorsStatic:api.auth.facebookSignInFailed'));
            return { status: 'error', reason: failure.reason, message: failure.message };
        }
    },

    confirmFacebookEmailCompletion: (completionHandle, code, termsVersion) => runAuthPublication<FacebookAuthResult>(async (publication) => {
        const epochAtStart = authEpoch;
        const writeMarkAtStart = getSessionWriteMark();
        try {
            const { confirmFacebookEmailCompletionApi } = await getAuthApi();
            const result = await confirmFacebookEmailCompletionApi(completionHandle, code, termsVersion);
            if (result.status !== 'authenticated') return result;
            return await finishFacebookAuthentication(result.user, epochAtStart, writeMarkAtStart, publication);
        } catch (error) {
            if (__DEV__) {
                console.error('Ошибка подтверждения email Facebook:', error);
            }
            const failure = authFailureFromError(error, i18nT('errorsStatic:api.auth.facebookSignInFailed'));
            return { status: 'error', reason: failure.reason, message: failure.message };
        }
    }, result => result.status === 'authenticated', () => ({ status: 'error', reason: 'unknown', message: i18nT('errorsStatic:api.auth.facebookSignInFailed') })),

    // --- logout ---
    logout: options => startLogout(options),

    // --- password reset ---
    sendPassword: async (email) => {
        try {
            const { resetPasswordLinkApi } = await getAuthApi();
            return await resetPasswordLinkApi(email);
        } catch (error) {
            if (__DEV__) {
                console.error('Ошибка при сбросе пароля:', error);
            }
            return authFailure('unknown', i18nT('shared:stores.authStore.proizoshla_oshibka_poprobuyte_esche_raz_fa0eb9e8'));
        }
    },

    // --- set new password ---
    setNewPassword: async (token, newPassword) => {
        const { setNewPasswordApi } = await getAuthApi();
        return await setNewPasswordApi(token, newPassword);
    },
    };
});

export const useAuthStore = createVerifiedAuthStore(rawAuthStore);

const resetAuthReminderRetirementForTests = installAuthReminderRetirement(useAuthStore);

rawAuthStore.subscribe((state, previous) => {
    const identity = state.isAuthenticated ? state.userId : null;
    const previousIdentity = previous.isAuthenticated ? previous.userId : null;
    if (identity === previousIdentity) return;
    if (previousIdentity !== null) noteAuthOwnerLeft();
    // #2898: на этом устройстве уже входили — гостевое намерение дальше ведёт
    // на «Войти», а не на регистрацию. Восстановленная сессия тоже считается.
    if (identity !== null) markSignedInBefore();
    // PUSH-2: владелец сессии уходит (выход, инвалидация, смена аккаунта) —
    // его локальные квестовые напоминания не должны всплыть у следующего
    // пользователя общего устройства. Best-effort и не зависит от кэша.
    const version = ++catalogIdentityVersion;
    const client = getActiveQueryClient();
    if (!client) return;
    const isCurrentIdentity = () => {
        const current = rawAuthStore.getState();
        return version === catalogIdentityVersion && (current.isAuthenticated ? current.userId : null) === identity;
    };
    const logoutReady = identity === null ? logoutCredentialsReady : undefined;
    const credentialsReady = isAuthPublicationInProgress()
        ? Promise.all([waitForAuthPublication(), logoutReady]).then(() => undefined) : logoutReady;
    // Восстановление сессии на старте (`checkAuthentication`, оба состояния без
    // `authReady`): «гость» до него значит «ещё не прочитано», а не выход.
    // Запросы этого окна уже ушли с учётными данными восстанавливаемой сессии —
    // `api/client.ts` берёт их на каждый запрос (cookie на web, токен из
    // хранилища на native), — так что ответ каталога уже личный. Отмена и второй
    // проход каталога удваивали ожидание лендинга города у вошедшего (#2167).
    // Вход и выход ставят `authReady` в том же `set` и сюда не попадают.
    const restoringSession = previousIdentity === null && !previous.authReady && !state.authReady;
    // Барьер учётных данных регистрируется до сброса: сброс поднимет активные
    // запросы на повторную загрузку, и каталог квестов не должен уехать за
    // данными раньше, чем сессия действительно закрыта.
    if (!restoringSession) void refreshQuestsCatalogIdentity(client, isCurrentIdentity, credentialsReady);
    // #1829: чужой кэш не переживает смену владельца сессии. Вход тоже считается
    // сменой, если в этом процессе уже был вошедший пользователь: между сбросом
    // на выходе и входом следующего в кэш мог лечь ответ, стартовавший ещё со
    // старой сессией, и второй проход сброса его не снимет, если к тому моменту
    // личность сменилась. Холодный старт (первый вход в процессе) сбросом не
    // задет: там сбрасывать нечего, а восстановленный офлайн-персист
    // (`utils/queryPersist.ts`) он бы снёс и заставил перезапросить всё.
    const hadOwnerBefore = previousIdentity !== null || sessionHadIdentity;
    if (identity !== null) sessionHadIdentity = true;
    if (hadOwnerBefore) {
        void dropQueryCacheForIdentityChange(client, isCurrentIdentity, credentialsReady);
    }
});

export const resetAuthStoreForTests = () => {
    authEpoch = 0;
    guestSignInEpoch = undefined;
    resetAuthReminderRetirementForTests();
    resetAuthTransitionForTests();
    identityCleanupTail = Promise.resolve();
    sessionHadIdentity = false;
    rawAuthStore.setState(INITIAL_AUTH_STATE);
};
