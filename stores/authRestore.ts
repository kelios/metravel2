import { Platform } from 'react-native';
import type { StoreApi } from 'zustand';
import type { AuthStore } from '@/stores/authState';
import type { UserProfileDto } from '@/api/user';
import { getActiveQueryClient } from '@/api/activeQueryClient';
import { queryKeys } from '@/api/queryKeys';
import { readSecureItem } from '@/utils/secureStorage';
import { getSessionWriteMark } from '@/utils/authTokenStore';
import { getStorageBatch, setStorageBatch, removeStorageBatch } from '@/utils/storageBatch';
import { ACCESS_TOKEN_STORAGE_KEY } from '@/utils/authPlatform';
import { normalizeProfileName, resolveProfileFullName } from '@/utils/profileName';
import { type beginAuthPublication, canReadPublicAsGuest, getAuthTransitionRevision, isAuthPublicationInProgress, isAuthTransitionBlocked, waitForAuthPublication, type AuthPublicationKind, type AuthPublicationPermit } from '@/utils/authTransition';
import { translate as i18nT } from '@/i18n';
import { showToast } from '@/utils/toast';
import { mayHaveWebSession } from '@/utils/csrf';

// These unpersisted catalogue keys have no initialData. Home/search already carry
// the verified owner in their keys; no private/offline domain is reset here.
const recoveredPublicCatalogKeys = [
    queryKeys.placesCatalogAll(), queryKeys.publicTripsAll(), queryKeys.communityTripsAll(),
    queryKeys.travelsPopular(), queryKeys.travelsOfMonth(), [queryKeys.travelsForQuest('')[0]],
];

type AuthRestoreDependencies = {
    set: StoreApi<AuthStore>['setState'];
    get: StoreApi<AuthStore>['getState'];
    getAuthEpoch: () => number;
    getAuthApi: () => Promise<typeof import('@/api/auth')>;
    fetchUserProfileViaCache: (userId: string, permit?: AuthPublicationPermit) => Promise<UserProfileDto | null>;
    normalizeAvatar: (raw: unknown) => string | null;
    runAuthPublication: <T>(work: (publication: NonNullable<ReturnType<typeof beginAuthPublication>>) => Promise<T>, accepted: (result: T) => boolean, busy: () => T, kind?: AuthPublicationKind) => Promise<T>;
};

/** One restore/coalescing lifetime per private store instance. The caller owns
 * the publication lease and epoch; read the epoch live across every await. */
export function createAuthRestore({ set, get, getAuthEpoch, getAuthApi, fetchUserProfileViaCache,
    normalizeAvatar, runAuthPublication }: AuthRestoreDependencies): AuthStore['checkAuthentication'] {
    let deferredAuthCheck: Promise<void> | undefined;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;
    let retryDelayMs = 2_000;

    const clearRetry = () => {
        if (retryTimer !== undefined) clearTimeout(retryTimer);
        retryTimer = undefined;
    };
    const scheduleRetry = () => {
        clearRetry();
        const epoch = getAuthEpoch();
        const revision = getAuthTransitionRevision();
        retryTimer = setTimeout(() => {
            retryTimer = undefined;
            if (epoch !== getAuthEpoch() || revision !== getAuthTransitionRevision() || !canReadPublicAsGuest()) return;
            void get().checkAuthentication().catch(() => undefined);
        }, retryDelayMs);
        // Node/Jest must not be kept alive by a retry; browsers/native timers have no unref.
        (retryTimer as { unref?: () => void }).unref?.();
        retryDelayMs = Math.min(60_000, retryDelayMs * 2);
    };

    /** Гость до открытия публикации: сессии взяться неоткуда и опровергать нечего. */
    const isPlainWebGuest = () => {
        const current = get();
        return !mayHaveWebSession() && !isAuthTransitionBlocked() && !current.isAuthenticated && !current.userId;
    };

    /**
     * #5435: публикация меняет revision, и транспорт отбрасывает ответы на запросы,
     * ушедшие до неё, — публичные каталоги гостя терялись, а `/user/me/` отвечал 401 на
     * каждой загрузке. Чистый гость в неё не входит вовсе; любое сомнение
     * (метаданные, `csrftoken`, вход во время чтения) — прежняя полная проверка.
     */
    const settlePlainWebGuest = async (): Promise<boolean> => {
        const epoch = getAuthEpoch();
        const revision = getAuthTransitionRevision();
        try {
            const { userId } = await getStorageBatch(['userId']);
            if (userId || epoch !== getAuthEpoch() || revision !== getAuthTransitionRevision() || !isPlainWebGuest()) return false;
        } catch { return false; }
        set({ isAuthenticated: false, userId: null, username: '', isSuperuser: false,
            userAvatar: null, isPremium: false, authReady: true });
        return true;
    };

    const restore = (): Promise<void> => {
        clearRetry();
        if (isAuthPublicationInProgress()) {
            // Storage/boot notifications during issuance must not check or
            // restore a half-published owner. Coalesce one follow-up check.
            if (!deferredAuthCheck) {
                deferredAuthCheck = (async () => {
                    while (isAuthPublicationInProgress()) await waitForAuthPublication();
                    await get().checkAuthentication();
                })().finally(() => { deferredAuthCheck = undefined; });
            }
            return deferredAuthCheck;
        }
        const recoveringPublicCatalogs = canReadPublicAsGuest();
        if (!recoveringPublicCatalogs) retryDelayMs = 2_000;
        return runAuthPublication<boolean>(async (publication) => {
            const epochAtStart = getAuthEpoch();
            try {
                const usesStoredToken = Platform.OS !== 'web';
                const [tokenRead, storageData] = await Promise.all([
                    usesStoredToken
                        ? readSecureItem(ACCESS_TOKEN_STORAGE_KEY)
                        : Promise.resolve({ value: null, unavailable: false }),
                    getStorageBatch(['userId', 'userName', 'isSuperuser', 'userAvatar']),
                ]);

                if (epochAtStart !== getAuthEpoch()) return false;

                // Сбой Keychain/SecureStore — не «токена нет». Схлопывать его в гостя
                // нельзя: сессия на сервере жива, а UI до конца запуска молчит (#1936).
                if (usesStoredToken && tokenRead.unavailable) {
                    const current = get();
                    const storedUserId = typeof storageData.userId === 'string' ? storageData.userId : '';
                    const hasSession = Boolean(current.isAuthenticated || current.userId || storedUserId);
                    if (hasSession) {
                        publication.markVerificationUnavailable();
                        // Metadata remains persisted for a later successful proof;
                        // it must not become an authenticated UI or owner key.
                        publication.maskUnavailableOwner(() => set({ isAuthenticated: false, userId: null, username: '',
                            isSuperuser: false, userAvatar: null, isPremium: false }));
                        // #2127: notify once, not every background recovery attempt.
                        if (!recoveringPublicCatalogs) void showToast({
                            type: 'error',
                            text1: i18nT('errorsStatic:api.auth.signInErrorTitle'),
                            text2: i18nT('errorsStatic:api.client.sessionExpired'),
                            position: 'bottom',
                        });
                    }
                    return false;
                }

                const token = tokenRead.value;

                if ((usesStoredToken && !token) || !storageData.userId) {
                    set({
                        isAuthenticated: false,
                        userId: null,
                        username: '',
                        isSuperuser: false,
                        userAvatar: null,
                        isPremium: false,
                    });
                    if (usesStoredToken) return !token;
                    // No local metadata is normal for a clean web guest, but is
                    // not proof that the ambient HttpOnly cookie is absent. Check
                    // the private principal: only authoritative null is guest;
                    // a cookie without metadata is uncertain, never adopted.
                    const revision = getAuthTransitionRevision();
                    try {
                        const { fetchAuthSessionIdentityApi } = await getAuthApi();
                        const actual = await fetchAuthSessionIdentityApi();
                        return epochAtStart === getAuthEpoch() && revision === getAuthTransitionRevision() && actual === null;
                    } catch {
                        if (epochAtStart === getAuthEpoch() && revision === getAuthTransitionRevision()) publication.markVerificationUnavailable();
                        return false;
                    }
                }

                const restoredAvatar = normalizeAvatar(storageData.userAvatar);
                let verifiedWebProfile: UserProfileDto | null = null;

                // A crash between writing credential B and metadata B can leave
                // native token B and stored owner A across process restarts. Memory
                // marks cannot prove this pair. Both native and cookie restores must
                // compare private principal with the metadata owner, never a public
                // profile or the mere presence of a token.
                const writeMark = getSessionWriteMark();
                const transition = getAuthTransitionRevision();
                let actual: string | null;
                try {
                    const { fetchAuthSessionIdentityApi } = await getAuthApi();
                    actual = await fetchAuthSessionIdentityApi();
                } catch (error) {
                    if (epochAtStart !== getAuthEpoch() || transition !== getAuthTransitionRevision()) return false;
                    publication.markVerificationUnavailable();
                    if (!usesStoredToken && __DEV__) console.error('Ошибка при проверке аутентификации:', error);
                    // Keep persisted non-secret metadata only for later recovery.
                    // The verified owner stays null; no ordinary private query or
                    // mutable owner scope is authorized while proof is unavailable.
                    publication.maskUnavailableOwner(() => set({ isAuthenticated: false, userId: null, username: '',
                        userAvatar: null, isSuperuser: false, isPremium: false }));
                    return false;
                }
                if (epochAtStart !== getAuthEpoch() || writeMark !== getSessionWriteMark() || transition !== getAuthTransitionRevision()) return false;
                if (actual !== storageData.userId) {
                    await removeStorageBatch(['userName', 'isSuperuser', 'userId', 'userAvatar']);
                    if (epochAtStart !== getAuthEpoch()) return false;
                    set({ isAuthenticated: false, userId: null, username: '',
                        isSuperuser: false, userAvatar: null, isPremium: false });
                    // A proven missing web cookie is a normal guest, not ambiguous.
                    return !usesStoredToken && actual === null;
                }
                if (!usesStoredToken) {
                    verifiedWebProfile = await fetchUserProfileViaCache(storageData.userId, publication.permit(storageData.userId));
                    if (epochAtStart !== getAuthEpoch() || writeMark !== getSessionWriteMark()) return false;
                    if (!verifiedWebProfile) {
                        await removeStorageBatch(['userName', 'isSuperuser', 'userId', 'userAvatar']);
                        if (epochAtStart !== getAuthEpoch()) return false;
                        set({ isAuthenticated: false, userId: null, username: '',
                            isSuperuser: false, userAvatar: null, isPremium: false });
                        return false;
                    }
                }

                const verifiedAvatar = normalizeAvatar(verifiedWebProfile?.avatar);
                const verifiedName = resolveProfileFullName(verifiedWebProfile);
                const storedName = normalizeProfileName(storageData.userName);

                if (recoveringPublicCatalogs) {
                    const cache = getActiveQueryClient()?.getQueryCache();
                    for (const queryKey of recoveredPublicCatalogKeys) {
                        // Drop the anonymous payload before exposing a verified owner.
                        // Reset cancels in-flight guest queries without replaying them.
                        cache?.findAll({ queryKey }).forEach(query => query.reset());
                    }
                }
                set({
                    isAuthenticated: true,
                    userId: storageData.userId,
                    username: verifiedName || storedName || '',
                    isSuperuser: storageData.isSuperuser === 'true',
                    userAvatar: verifiedAvatar ?? restoredAvatar,
                    isPremium: verifiedWebProfile?.is_premium ?? false,
                });

                // Профиль уже получен выше через общий кэш ради дедупликации с
                // useUserProfile. Смена владельца (#1829) сбрасывает кэш синхронно
                // внутри `set` выше, поэтому свежий профиль возвращается обратно —
                // иначе экран профиля запросил бы его вторым запросом.
                if (verifiedWebProfile && storageData.userId) {
                    getActiveQueryClient()?.setQueryData(
                        queryKeys.userProfile(storageData.userId),
                        verifiedWebProfile,
                    );
                }

                // Always fetch profile in background to ensure avatar + premium flag are up-to-date.
                // Route through the mounted QueryClient + shared queryKey so this request
                // dedupes with useUserProfile (the profile screen) instead of firing twice.
                if (usesStoredToken && storageData.userId && !verifiedWebProfile) {
                    waitForAuthPublication().then(() => epochAtStart === getAuthEpoch() && !isAuthTransitionBlocked()
                        ? fetchUserProfileViaCache(storageData.userId!) : null)
                        .then((profile) => {
                            if (epochAtStart !== getAuthEpoch()) return;
                            const profileName = resolveProfileFullName(profile);
                            set((s) => ({
                                isPremium: profile?.is_premium ?? false,
                                username: profileName || s.username,
                            }));
                            if (profileName) {
                                setStorageBatch([['userName', profileName]]).catch(() => undefined);
                            }
                            const avatar = normalizeAvatar(profile?.avatar);
                            if (avatar) {
                                set((s) => ({
                                    userAvatar: avatar,
                                    profileRefreshToken: s.profileRefreshToken + 1,
                                }));
                                setStorageBatch([['userAvatar', avatar]]).catch(() => undefined);
                            } else if (restoredAvatar) {
                                // Avatar was removed on server — clear local copy
                                set({ userAvatar: null });
                                removeStorageBatch(['userAvatar']).catch(() => undefined);
                            }
                        })
                        .catch(() => undefined);
                }
                return true;
            } catch (error) {
                if (epochAtStart !== getAuthEpoch()) return false;
                if (__DEV__) {
                    console.error('Ошибка при проверке аутентификации:', error);
                }
                set({
                    isAuthenticated: false,
                    userId: null,
                    username: '',
                    isSuperuser: false,
                    userAvatar: null,
                });
                return false;
            } finally {
                if (epochAtStart === getAuthEpoch()) {
                    set({ authReady: true });
                }
            }
        }, result => result, () => false, 'verification').then((verified) => {
            if (canReadPublicAsGuest()) {
                scheduleRetry();
                return;
            }
            retryDelayMs = 2_000;
            if (!verified || !recoveringPublicCatalogs || !get().isAuthenticated) return;
            // Only after the identity barrier opens. A mounted observer may
            // already have started the same read, so join rather than cancel it.
            const client = getActiveQueryClient();
            if (!client) return;
            for (const queryKey of recoveredPublicCatalogKeys) {
                void client.refetchQueries({ queryKey, type: 'active' }, { cancelRefetch: false });
            }
        });
    };

    return async () => {
        if (isPlainWebGuest() && await settlePlainWebGuest()) {
            clearRetry();
            retryDelayMs = 2_000;
            return;
        }
        await restore();
    };
}
