// #2142: a successful cold start reads as one launch screen — the gate shows
// the launch cover while deciding/prompting, the lock screen only on refusal,
// and holds the native splash until it has decided.
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import AsyncStorage from '@react-native-async-storage/async-storage';
import { translate as i18nT } from '@/i18n';
import {
  resetLaunchReadinessForTests,
  useLaunchReadinessStore,
} from '@/stores/launchReadinessStore';

const mockAuthenticate = jest.fn<Promise<boolean>, [string?]>();
const mockLogout = jest.fn();
const mockCheckAuth = jest.fn();
const mockRecheck = jest.fn();
let mockScopeKey: string | null = 'A1';
jest.mock('@/utils/catalogMatchScope', () => ({ getCatalogMatchScopeKey: () => mockScopeKey, getNoCatalogMatchScope: () => null, subscribeCatalogMatchScope: () => () => {} }));
let mockAuth = { isAuthenticated: true, authReady: true, logout: mockLogout, checkAuthentication: mockCheckAuth };
let mockBiometric = {
  isAvailable: true,
  isEnrolled: true,
  isEnabled: true,
  isChecking: false,
  preference: 'enabled', hardware: 'ready', recheck: mockRecheck,
  authenticate: (message?: string) => mockAuthenticate(message),
};

jest.mock('@/context/AuthContext', () => ({
  useAuth: () => mockAuth,
}));
jest.mock('@/hooks/useBiometricAuth', () => ({
  useBiometricAuth: () => mockBiometric,
}));

// Resolve both native runtime layers as Metro does. Leave the actual gate
// and onboarding in place, isolating unrelated startup effects.
let mockConsent: 'unknown' | 'denied' = 'unknown';
jest.mock('@/hooks/useAppTelemetryConsent', () => ({ useAppTelemetryConsent: () => mockConsent }));
jest.mock('@/hooks/usePushNotifications', () => ({ usePushNotifications: () => undefined }));
jest.mock('@/hooks/useIncomingAppLinks.native', () => ({ useIncomingAppLinks: () => undefined }));
jest.mock('@/hooks/useResumeActiveQuest.native', () => ({ useResumeActiveQuest: () => undefined }));
jest.mock('@/utils/questAnswerTelemetryConsent.native', () => ({}));
jest.mock('@/services/offline/offlineCatalog', () => ({ offlineCatalog: { runStartupMaintenance: jest.fn() } }));
jest.mock('@/components/layout/BiometricGate', () => jest.requireActual('@/components/layout/BiometricGate.native'));
jest.mock('@/components/onboarding/OnboardingScreen', () => jest.requireActual('@/components/onboarding/OnboardingScreen.native'));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

import NativeAppRuntime from '@/components/layout/NativeAppRuntime.native';
import { ReplayOnboardingButton } from '@/components/onboarding/OnboardingScreen.native';
import BiometricGate from '@/components/layout/BiometricGate.native';

const LOCKED_TITLE = i18nT('navigation:components.layout.BiometricGate.metravel_zablokirovan_8dcb0074');
const LOGOUT_LABEL = i18nT('navigation:components.layout.BiometricGate.vyyti_iz_akkaunta_22641000');
const CLEANUP_ERROR = i18nT('errorsStatic:api.auth.cleanupIncomplete');
const UNLOCK_LABEL = i18nT('navigation:components.layout.BiometricGate.razblokirovat_f1634eec');
// The cover is decorative and hidden from assistive tech, like the native splash.
const HIDDEN = { includeHiddenElements: true };
const gateSettled = () => useLaunchReadinessStore.getState().ready.biometricGate;

function deferred() {
  let resolve!: (value: boolean) => void;
  const promise = new Promise<boolean>((r) => { resolve = r; });
  return { promise, resolve };
}

describe('BiometricGate (native)', () => {
  beforeEach(() => {
    resetLaunchReadinessForTests();
    mockAuthenticate.mockReset();
    mockLogout.mockReset(); mockCheckAuth.mockReset(); mockRecheck.mockReset(); mockScopeKey = 'A1';
    mockAuth = { isAuthenticated: true, authReady: true, logout: mockLogout, checkAuthentication: mockCheckAuth };
    mockBiometric = { ...mockBiometric, isAvailable: true, isEnrolled: true, isEnabled: true, isChecking: false, preference:'enabled', hardware:'ready' };
  });

  it('keeps replay in the consent-gated root and leaves the biometric lock in charge', async () => {
    mockAuthenticate.mockResolvedValueOnce(false);
    mockConsent = 'unknown';
    await AsyncStorage.setItem('metravel.onboarding.v1', '1');
    const app = () => <><NativeAppRuntime /><ReplayOnboardingButton /></>;
    const ui = await render(app());
    expect(await screen.findByText(LOCKED_TITLE)).toBeTruthy();
    expect(screen.queryByTestId('native-onboarding-replay', HIDDEN)).toBeNull();
    mockConsent = 'denied';
    await ui.rerender(app());
    // Simulate a command from behind the lock. A replay cannot release the
    // opaque modal or push another native modal above it.
    await fireEvent.press(await screen.findByTestId('native-onboarding-replay', HIDDEN));
    expect(screen.getByTestId('native-onboarding-overlay', HIDDEN)).toBeTruthy();
    expect(screen.getByTestId('biometric-native-modal', HIDDEN).props.transparent).toBe(false);
    expect(screen.getByText(LOCKED_TITLE, HIDDEN)).toBeTruthy();
    expect(mockAuthenticate).toHaveBeenCalledTimes(1);
    expect(mockLogout).not.toHaveBeenCalled();
    await ui.unmount();
    await AsyncStorage.removeItem('metravel.onboarding.v1');
  });

  it('shows the launch cover, not «заблокирован», while the Face ID prompt is open', async () => {
    const prompt = deferred();
    mockAuthenticate.mockReturnValue(prompt.promise);
    await render(<BiometricGate />);

    await waitFor(() => expect(mockAuthenticate).toHaveBeenCalledTimes(1));
    expect(screen.getByTestId('launch-cover', HIDDEN)).toBeTruthy();
    expect(screen.queryByText(LOCKED_TITLE)).toBeNull();
    expect(gateSettled()).toBe(false);

    await act(async () => { prompt.resolve(true); });
    expect(screen.queryByTestId('launch-cover', HIDDEN)).toBeNull();
    expect(screen.queryByText(LOCKED_TITLE)).toBeNull();
    expect(gateSettled()).toBe(true);
  });

  it('shows the lock screen with retry after a cancelled prompt', async () => {
    mockAuthenticate.mockResolvedValueOnce(false);
    await render(<BiometricGate />);

    expect(await screen.findByText(LOCKED_TITLE)).toBeTruthy();
    expect(gateSettled()).toBe(true);

    const retry = deferred();
    mockAuthenticate.mockReturnValueOnce(retry.promise);
    await act(async () => { await fireEvent.press(screen.getByText(UNLOCK_LABEL)); });
    // Retry: the system prompt runs over the cover again, never over the lock text.
    expect(mockAuthenticate).toHaveBeenCalledTimes(2);
    await act(async () => { retry.resolve(true); });
    expect(screen.queryByText(LOCKED_TITLE)).toBeNull();
  });

  it('holds the cover and the splash while auth restore or the device probe is running', async () => {
    mockScopeKey = null; mockAuth = { ...mockAuth, authReady: false, isAuthenticated: false };
    mockBiometric = { ...mockBiometric, isEnabled: false, isChecking: true, preference:'checking', hardware:'checking' };
    await render(<BiometricGate />);

    expect(screen.getByTestId('launch-cover', HIDDEN)).toBeTruthy();
    expect(mockAuthenticate).not.toHaveBeenCalled();
    expect(gateSettled()).toBe(false);
  });

  it('opens without a prompt when biometrics are off and releases the splash', async () => {
    mockBiometric = { ...mockBiometric, isEnabled: false, preference:'disabled' };
    await render(<BiometricGate />);

    await waitFor(() => expect(gateSettled()).toBe(true));
    expect(screen.queryByTestId('launch-cover', HIDDEN)).toBeNull();
    expect(mockAuthenticate).not.toHaveBeenCalled();
  });

  it('a guest start opens without a prompt', async () => {
    mockScopeKey = 'guest'; mockAuth = { ...mockAuth, isAuthenticated: false };
    await render(<BiometricGate />);

    await waitFor(() => expect(gateSettled()).toBe(true));
    expect(mockAuthenticate).not.toHaveBeenCalled();
  });

  it('the launch failsafe replaces unresolved preference with opaque secure recovery', async () => {
    mockBiometric = { ...mockBiometric, isEnabled: false, isChecking: true, preference:'checking', hardware:'checking' };
    await render(<BiometricGate />);
    expect(screen.getByTestId('launch-cover', HIDDEN)).toBeTruthy();

    await act(() => { useLaunchReadinessStore.getState().expireLaunchFailsafe(); });
    await waitFor(() => expect(screen.getByText(LOCKED_TITLE)).toBeTruthy());
    expect(screen.queryByTestId('launch-cover', HIDDEN)).toBeNull();
    expect(screen.getByTestId('biometric-modal').props.accessibilityViewIsModal).toBe(true);
    expect(screen.getByTestId('biometric-native-modal', HIDDEN).props.transparent).toBe(false);
    await act(async () => { screen.getByTestId('biometric-native-modal', HIDDEN).props.onRequestClose(); });
    expect(screen.getByText(LOCKED_TITLE)).toBeTruthy();
    expect(mockAuthenticate).not.toHaveBeenCalled();
  });

  it('a probe that settles after the failsafe still prompts (the failsafe does not consume the decision)', async () => {
    mockScopeKey = null; mockAuth = { ...mockAuth, authReady: false, isAuthenticated: false };
    mockBiometric = { ...mockBiometric, isEnabled: false, isChecking: true, preference:'checking', hardware:'checking' };
    const prompt = deferred();
    mockAuthenticate.mockReturnValue(prompt.promise);
    const view = await render(<BiometricGate />);

    await act(() => { useLaunchReadinessStore.getState().expireLaunchFailsafe(); });
    await waitFor(() => expect(screen.getByText(LOCKED_TITLE)).toBeTruthy());

    mockScopeKey='A2'; mockAuth = { ...mockAuth, authReady: true, isAuthenticated: true };
    mockBiometric = { ...mockBiometric, isEnabled: true, isChecking: false, preference:'enabled', hardware:'ready' };
    await view.rerender(<BiometricGate />);
    await waitFor(() => expect(mockAuthenticate).toHaveBeenCalledTimes(1));
    expect(screen.getByTestId('launch-cover', HIDDEN)).toBeTruthy();

    await act(async () => { prompt.resolve(true); });
    expect(screen.queryByTestId('launch-cover', HIDDEN)).toBeNull();
    expect(mockAuthenticate).toHaveBeenCalledTimes(1);
  });

  it('decides once per cold start: a later sign-in does not prompt', async () => {
    mockScopeKey = 'guest'; mockAuth = { ...mockAuth, isAuthenticated: false };
    const view = await render(<BiometricGate />);
    await waitFor(() => expect(gateSettled()).toBe(true));

    mockScopeKey = 'A2'; mockAuth = { ...mockAuth, isAuthenticated: true };
    await view.rerender(<BiometricGate />);
    expect(mockAuthenticate).not.toHaveBeenCalled();
    expect(screen.queryByTestId('launch-cover', HIDDEN)).toBeNull();
  });
  it('known enabled but enrollment unavailable never opens, even after splash failsafe', async () => {
    mockBiometric = { ...mockBiometric, isAvailable:false, isEnrolled:false, hardware:'unavailable' };
    await render(<BiometricGate />);
    expect(await screen.findByText(LOCKED_TITLE)).toBeTruthy();
    expect(mockAuthenticate).not.toHaveBeenCalled();
  });

  it('late OS success from retired A→B→A cannot unlock the replacement activation', async () => {
    const old = deferred(), current = deferred();
    mockAuthenticate.mockReturnValueOnce(old.promise).mockReturnValueOnce(current.promise);
    const rendered = await render(<BiometricGate />);
    await waitFor(() => expect(mockAuthenticate).toHaveBeenCalledTimes(1));
    mockScopeKey='B1'; await rendered.rerender(<BiometricGate />);
    mockScopeKey='A2'; await rendered.rerender(<BiometricGate />);
    expect(mockAuthenticate).toHaveBeenCalledTimes(1);
    await act(async () => { old.resolve(true); });
    await waitFor(() => expect(mockAuthenticate).toHaveBeenCalledTimes(2));
    expect(screen.getByTestId('biometric-modal')).toBeTruthy();
    await act(async () => { current.resolve(true); });
    expect(screen.queryByTestId('biometric-modal')).toBeNull();
  });

  it('hanging OS prompt shows recovery, disables duplicate prompt, logout remains available', async () => {
    jest.useFakeTimers();
    try {
      const hung = deferred(); mockAuthenticate.mockReturnValue(hung.promise);
      await render(<BiometricGate />);
      await act(async () => { jest.advanceTimersByTime(12000); });
      expect(screen.getByText(LOCKED_TITLE)).toBeTruthy();
      await act(async () => { fireEvent.press(screen.getByText(UNLOCK_LABEL)); });
      expect(mockAuthenticate).toHaveBeenCalledTimes(1);
      await act(async () => { fireEvent.press(screen.getByText(i18nT('navigation:components.layout.BiometricGate.vyyti_iz_akkaunta_22641000'))); });
      expect(mockLogout).toHaveBeenCalledTimes(1);
      mockScopeKey='guest'; mockAuth={ ...mockAuth, isAuthenticated:false };
      await act(async () => { hung.resolve(true); });
    } finally { jest.clearAllTimers(); jest.useRealTimers(); }
  });

  it('keeps logout retry visible through a failed publication until the guest is confirmed', async () => {
    mockAuthenticate.mockResolvedValueOnce(false);
    const first = deferred(), second = deferred();
    mockLogout.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
    const ui = await render(<BiometricGate />);
    await fireEvent.press(await screen.findByText(LOGOUT_LABEL));
    mockScopeKey = null;
    mockAuth = { ...mockAuth, authReady: false, isAuthenticated: false };
    await ui.rerender(<BiometricGate />);
    expect(screen.getByText(LOCKED_TITLE)).toBeTruthy();
    await fireEvent.press(screen.getByText(LOGOUT_LABEL));
    expect(mockLogout).toHaveBeenCalledTimes(1);

    // Re-publishing the same account has a fresh runtime scope. It must not
    // trigger a new automatic biometric prompt above the failure message.
    mockScopeKey = 'A1-republished';
    mockAuth = { ...mockAuth, authReady: true, isAuthenticated: true };
    await ui.rerender(<BiometricGate />);
    await act(async () => { first.resolve(false); });
    expect(screen.getByText(CLEANUP_ERROR)).toBeTruthy();
    expect(mockAuthenticate).toHaveBeenCalledTimes(1);

    await fireEvent.press(screen.getByText(LOGOUT_LABEL));
    expect(mockLogout).toHaveBeenCalledTimes(2);
    mockScopeKey = 'guest';
    mockAuth = { ...mockAuth, isAuthenticated: false };
    await ui.rerender(<BiometricGate />);
    expect(screen.getByText(LOCKED_TITLE)).toBeTruthy();
    await act(async () => { second.resolve(true); });
    expect(screen.queryByTestId('biometric-modal')).toBeNull();
  });

  it('retries logout instead of rechecking identity when cleanup fails with an unknown session', async () => {
    mockScopeKey = null;
    mockAuth = { ...mockAuth, authReady: false, isAuthenticated: false };
    useLaunchReadinessStore.getState().expireLaunchFailsafe();
    mockLogout.mockResolvedValue(false);
    await render(<BiometricGate />);
    await fireEvent.press(screen.getByText(LOGOUT_LABEL));
    expect(screen.getByText(CLEANUP_ERROR)).toBeTruthy();
    await fireEvent.press(screen.getByText(i18nT('errors:app.error.poprobovat_snova_86f28e83')));
    expect(mockLogout).toHaveBeenCalledTimes(2);
    expect(mockCheckAuth).not.toHaveBeenCalled();
    expect(screen.getByText(LOCKED_TITLE)).toBeTruthy();
  });

  it('rejects late biometric success after a failed sign-out and accepts a fresh manual prompt', async () => {
    jest.useFakeTimers();
    try {
      const late = deferred();
      mockAuthenticate.mockReturnValueOnce(late.promise).mockResolvedValueOnce(true);
      mockLogout.mockRejectedValueOnce(new Error('unavailable'));
      await render(<BiometricGate />);
      await act(async () => { jest.advanceTimersByTime(12000); });
      await fireEvent.press(screen.getByText(LOGOUT_LABEL));
      await act(async () => { late.resolve(true); });
      expect(screen.getByText(CLEANUP_ERROR)).toBeTruthy();
      await fireEvent.press(screen.getByText(UNLOCK_LABEL));
      expect(mockAuthenticate).toHaveBeenCalledTimes(2);
      expect(screen.queryByTestId('biometric-modal')).toBeNull();
    } finally { jest.clearAllTimers(); jest.useRealTimers(); }
  });

  it('unknown preference retry re-reads but cannot send an OS prompt until verified', async () => {
    mockBiometric={ ...mockBiometric, preference:'unknown', hardware:'unknown' };
    useLaunchReadinessStore.getState().expireLaunchFailsafe();
    await render(<BiometricGate />);
    await act(async () => { fireEvent.press(screen.getByText(i18nT('errors:app.error.poprobovat_snova_86f28e83'))); });
    expect(mockRecheck).toHaveBeenCalledTimes(1);
    expect(mockAuthenticate).not.toHaveBeenCalled();
    expect(screen.getByText(LOCKED_TITLE)).toBeTruthy();
  });

});
