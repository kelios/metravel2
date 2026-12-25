import { createContext } from 'react';
// Из лист-модуля, а не из тяжёлого `authStore`: value-импорт store сюда создавал
// цикл импорта (ломал TDZ в других модулях при инициализации). (FE-ARCH P3)
import { INITIAL_AUTH_STATE, type AuthStore } from '@/stores/authState';

// This alias is the selector result contract, not the context value.
export type AuthContextType = AuthStore;
export const AUTH_PROVIDER_PRESENT = true as const;
export type AuthProviderPresence = typeof AUTH_PROVIDER_PRESENT;

// Состояние берём из единого INITIAL_AUTH_STATE (новое поле AuthState автоматически
// попадает сюда — не нужно править fallback отдельно). No-op экшены перечислены явно
// и БЕЗ `as AuthStore`: если в AuthActions добавят экшен, TS упадёт здесь, а не молча
// пропустит дыру в типах. (FE-ARCH P3)
export const createAuthFallbackValue = (): AuthStore => ({
  ...INITIAL_AUTH_STATE,
  setUserAvatar: () => {},
  triggerProfileRefresh: () => {},
  invalidateAuthState: () => {},
  applyConfirmedAccountSession: () => {},
  checkAuthentication: async () => {},
  // #1944: отказ входа несёт причину. Без провайдера это не ответ сервера,
  // поэтому `unknown` и пустой текст — форма подставит свой запасной.
  login: async () => ({ ok: false, reason: 'unknown', message: '' }),
  loginWithGoogle: async () => ({ ok: false, reason: 'unknown', message: '' }),
  loginWithApple: async () => ({ status: 'error', message: '' }),
  loginWithFacebook: async () => ({ status: 'error', message: '' }),
  startFacebookEmailCompletion: async () => ({ status: 'error', message: '' }),
  confirmFacebookEmailCompletion: async () => ({ status: 'error', message: '' }),
  logout: async () => false,
  sendPassword: async () => ({ ok: false, reason: 'unknown', message: '' }),
  setNewPassword: async () => ({ ok: false, reason: 'unknown', message: '' }),
});

const globalForAuthContext = globalThis as any;
// Provider wiring only: read verified auth state through useAuth/selectors.
export const AuthContext: ReturnType<typeof createContext<AuthProviderPresence | undefined>> =
  globalForAuthContext.__metravelAuthContext ??
  createContext<AuthProviderPresence | undefined>(undefined);
globalForAuthContext.__metravelAuthContext = AuthContext;
