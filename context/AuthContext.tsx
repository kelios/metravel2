// context/AuthContext.tsx
// Тонкий фасад над stores/authStore.ts (Zustand).
// Сохраняет обратную совместимость: AuthProvider + useAuth() работают как раньше.
// Вся логика (login, logout, checkAuthentication, epoch guard) живёт в authStore.

import { FC, ReactNode, useContext, useEffect, useMemo } from 'react';
import { AppState, Platform } from 'react-native';
import { setAuthInvalidationHandler, setAuthSessionProbe } from '@/api/authInvalidation';
import { useAuthStore, type AuthStore } from '@/stores/authStore';
import { isAuthPublicationInProgress, isAuthTransitionBlocked, needsAuthIdentityProof } from '@/utils/authTransition';
import { useShallow } from 'zustand/react/shallow';
import { cancelNativeQuestReturnReminder } from '@/services/nativeLogoutPush';
import { AuthContext, type AuthContextType } from '@/context/authContextBase';
import {
    clearQuestFinishRecord,
    questRetentionOwnerId,
    readQuestFinishRecord,
} from '@/utils/questReturnVisit';

interface AuthProviderProps {
    children: ReactNode;
}

export const AuthProvider: FC<AuthProviderProps> = ({ children }) => {
    // Select only the stable action references needed for initialization.
    // State is NOT subscribed here — consumers pick their own slices via useAuth().
    const authReady = useAuthStore((s) => s.authReady);
    const checkAuthentication = useAuthStore((s) => s.checkAuthentication);
    const invalidateAuthState = useAuthStore((s) => s.invalidateAuthState);
    // A masked owner is not a real logout. Only settled, authoritative identity
    // transitions retire local finish records and owner-specific reminders.
    useEffect(() => {
        let previousOwnerId: string | undefined;
        const retired = new Set<string>();
        let cleaning = false;
        let reconcileAgain = false;
        let mounted = true;
        const settledOwner = () => {
            const state = useAuthStore.getState();
            return !state.authReady || isAuthTransitionBlocked() ? undefined : questRetentionOwnerId(state.userId);
        };
        const reconcile = () => {
            const owner = settledOwner();
            if (owner === undefined) return;
            if (previousOwnerId !== undefined && previousOwnerId !== owner) retired.add(previousOwnerId);
            previousOwnerId = owner;
            retired.delete(owner);
            if (cleaning) { reconcileAgain = true; return; }
            if (!retired.size) return;
            cleaning = true;
            void (async () => {
                for (const oldOwner of [...retired]) {
                    const stillRetired = () => {
                        const currentOwner = settledOwner();
                        return mounted && currentOwner !== undefined && currentOwner !== oldOwner && retired.has(oldOwner);
                    };
                    if (!stillRetired()) break;
                    const record = await readQuestFinishRecord(oldOwner);
                    if (!stillRetired()) break;
                    if (record) await cancelNativeQuestReturnReminder(oldOwner, record.questId, stillRetired);
                    if (!stillRetired()) break;
                    await clearQuestFinishRecord(oldOwner, stillRetired);
                    if (!stillRetired()) break;
                    retired.delete(oldOwner);
                }
            })().catch(() => { /* retry on next settled owner notification */ }).then(() => {
                cleaning = false;
                const again = reconcileAgain;
                reconcileAgain = false;
                if (mounted && again && settledOwner() !== undefined && retired.size > 0) reconcile();
            });
        };
        const unsubscribe = useAuthStore.subscribe(reconcile);
        reconcile();
        return () => { mounted = false; unsubscribe(); };
    }, []);

    // При первой загрузке проверяем данные аутентификации.
    // On web, defer to reduce TBT during initial render (AsyncStorage + API call).
    // The header's sign-in state waits for this check, so «Timeout policy» caps
    // the idle deadline at 1000 ms (#2020).
    useEffect(() => {
        if (authReady || isAuthPublicationInProgress()) return;
        if (Platform.OS === 'web' && typeof window !== 'undefined' && 'requestIdleCallback' in window) {
            const id = (window as any).requestIdleCallback(() => checkAuthentication(), { timeout: 1000 });
            return () => { try { (window as any).cancelIdleCallback(id); } catch { /* noop */ } };
        }
        checkAuthentication();
        return undefined;
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [authReady]);

    // A native offline restore is display-only until private principal can be
    // proven. Retry on resume/reconnect; never silently grant an owner scope.
    useEffect(() => {
        const retry = () => {
            if (needsAuthIdentityProof() && !isAuthPublicationInProgress()) void checkAuthentication();
        };
        if (Platform.OS === 'web' && typeof window !== 'undefined') {
            window.addEventListener('online', retry);
            return () => window.removeEventListener('online', retry);
        }
        const subscription = AppState?.addEventListener?.('change', state => { if (state === 'active') retry(); });
        return () => subscription?.remove();
    }, [checkAuthentication]);

    // Регистрируем invalidation handler для api client (вызывается при 401)
    useEffect(() => {
        setAuthInvalidationHandler(invalidateAuthState);
        // Та же регистрация в обратную сторону: транспорту нужно знать, считает
        // ли приложение себя залогиненным, чтобы не запрещать гостю анонимную
        // запись и не отправлять анонимно запись живой сессии (#1921).
        setAuthSessionProbe(() => useAuthStore.getState().isAuthenticated);
        return () => {
            setAuthInvalidationHandler(null);
            setAuthSessionProbe(null);
        };
    }, [invalidateAuthState]);

    // Cross-tab sync follows non-secret user metadata on web. Auth credentials
    // live only in the shared HttpOnly cookie, so token-storage events are kept
    // solely as a legacy migration signal.
    useEffect(() => {
        if (Platform.OS !== 'web' || typeof window === 'undefined') return;
        const onStorage = (e: StorageEvent) => {
            if (e.key === 'userId') {
                if (!e.newValue) {
                    invalidateAuthState();
                } else {
                    checkAuthentication();
                }
            } else if (e.key === 'secure_userToken') {
                // A legacy token appearing/disappearing must never be consumed;
                // re-checking also lets secureStorage purge the obsolete key.
                checkAuthentication();
            }
        };
        window.addEventListener('storage', onStorage);
        return () => window.removeEventListener('storage', onStorage);
    }, [checkAuthentication, invalidateAuthState]);

    // Provider value is a stable sentinel — useAuth reads directly from Zustand.
    const value = useMemo(() => ({} as AuthStore), []);

    return (
        <AuthContext.Provider value={value}>
            {children}
        </AuthContext.Provider>
    );
};

const selectAuthStore = (state: AuthContextType) => state;

// Callers can select only the fields they need while retaining the provider guard.
export const useAuth: {
    <T>(selector: (state: AuthContextType) => T): T;
    (): AuthContextType;
} = <T = AuthContextType,>(
    selector = selectAuthStore as (state: AuthContextType) => T,
): T => {
    const context = useContext(AuthContext);
    if (!context) {
        throw new Error('useAuth must be used within an AuthProvider');
    }
    return useAuthStore(useShallow(selector));
};
