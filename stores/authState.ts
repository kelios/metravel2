// stores/authState.ts
// Лист-модуль: формы состояния/экшенов auth + начальное состояние. Держим его
// БЕЗ рантайм-зависимостей (тяжёлый `authStore` тянет zustand/secureStorage/i18n),
// чтобы потребители типов (напр. `authContextBase`) и `INITIAL_AUTH_STATE` не
// создавали циклический импорт через store. (FE-ARCH P3)

import type { AppleAuthResult, AppleCredentialPayload } from '@/api/appleAuth';
import type {
    FacebookAuthResult,
    FacebookCompletionStartResult,
    FacebookCredentialPayload,
} from '@/api/auth';
import type { AuthOutcome, PasswordResetOutcome } from '@/utils/authFailure';

export interface AuthState {
    isAuthenticated: boolean;
    username: string;
    isSuperuser: boolean;
    userId: string | null;
    userAvatar: string | null;
    authReady: boolean;
    profileRefreshToken: number;
    // Серверный premium-флаг для PDF-paywall (BE #293). Не персистится — берём свежим из профиля.
    isPremium: boolean;
}

export interface AuthActions {
    // Личность (isAuthenticated/userId/username/isSuperuser) меняется только
    // атомарными действиями (`login`, `applyConfirmedAccountSession`,
    // `invalidateAuthState`, соц-вход), которые держат инвариант
    // isAuthenticated ⇔ userId. Сырые сеттеры этих полей убраны: публичный
    // `setIsAuthenticated` (как и `setUserId(null)`) позволял вручную завести
    // состояние «залогинен без userId» и воспроизвести #1462 одной строкой. (#1470)
    // `setUserAvatar` оставлен — он меняет только аватар (оптимистичный апдейт в
    // useAvatarUpload/useUserProfile) и инвариант личности не трогает.
    setUserAvatar: (v: string | null) => void;
    triggerProfileRefresh: () => void;
    invalidateAuthState: () => void;
    applyConfirmedAccountSession: (session: {
        userId: string | number;
        userName?: unknown;
    }) => void;
    checkAuthentication: () => Promise<void>;
    // #1944: вход возвращает причину отказа, а не голый `false`. Форма обязана
    // отличать обрыв связи от отказа сервера: на `false` она писала «Неверный
    // email или пароль» даже в авиарежиме.
    // #2132: `termsVersion` — версия условий, которую человек отметил на форме
    // входа или регистрации. Соцвход и регистрация передают её серверу в теле
    // запроса (#2128), вход по паролю записывает согласие сразу после входа.
    login: (email: string, password: string, termsVersion?: string) => Promise<AuthOutcome>;
    loginWithGoogle: (credential: string, termsVersion?: string) => Promise<AuthOutcome>;
    loginWithApple: (credential: AppleCredentialPayload, termsVersion?: string) => Promise<AppleAuthResult>;
    loginWithFacebook: (
        credential: FacebookCredentialPayload,
        termsVersion?: string,
    ) => Promise<FacebookAuthResult>;
    startFacebookEmailCompletion: (
        completionHandle: string,
        email: string,
    ) => Promise<FacebookCompletionStartResult>;
    confirmFacebookEmailCompletion: (
        completionHandle: string,
        code: string,
        termsVersion?: string,
    ) => Promise<FacebookAuthResult>;
    logout: (options?: { serverAlreadyRevoked?: boolean; inlineFailure?: boolean }) => Promise<boolean>;
    // #2042: успех/отказ сброса решает статус ответа, а не текст сообщения.
    sendPassword: (email: string) => Promise<PasswordResetOutcome>;
    // #2127: причина отказа и текст успеха — из слоя api, экран показывает их сам.
    setNewPassword: (token: string, newPassword: string) => Promise<PasswordResetOutcome>;
}

export type AuthStore = AuthState & AuthActions;

export const INITIAL_AUTH_STATE: AuthState = {
    isAuthenticated: false,
    username: '',
    isSuperuser: false,
    userId: null,
    userAvatar: null,
    authReady: false,
    profileRefreshToken: 0,
    isPremium: false,
};
