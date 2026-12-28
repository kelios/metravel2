import { act, fireEvent, render, renderHook } from '@testing-library/react-native';


const mockApiRequest = jest.fn();
const mockScopeListeners = new Set<() => void>();
let mockOwner: string | null = '7';
let mockGeneration = 1;
let mockMark = 1;
let mockAuthReady = true;
const mockAuthState = () => ({ authReady: mockAuthReady, isAuthenticated: mockOwner !== null, userId: mockOwner });
const mockSubscribe = (listener: () => void) => { mockScopeListeners.add(listener); return () => { mockScopeListeners.delete(listener); }; };
jest.mock('@/stores/authStore', () => {
  const React = require('react');
  const useAuthStore = Object.assign((select: (state: ReturnType<typeof mockAuthState>) => unknown) =>
    React.useSyncExternalStore((listener: () => void) => mockSubscribe(listener), () => select(mockAuthState())), {
    getState: () => mockAuthState(), subscribe: (listener: () => void) => mockSubscribe(listener),
  });
  return { useAuthStore, getAuthSessionGeneration: () => mockGeneration };
});
jest.mock('@/utils/authTokenStore', () => ({ getSessionWriteMark: () => mockMark, subscribeSessionWriteMark: (listener: () => void) => mockSubscribe(listener) }));
jest.mock('@/utils/authTransition', () => ({ getAuthTransitionRevision: () => 1, subscribeAuthTransition: (listener: () => void) => mockSubscribe(listener), isAuthTransitionBlocked: () => false }));
jest.mock('@/hooks/useTheme', () => ({ useThemedColors: () => ({ primary: '#184d3a', surface: '#fff', backgroundSecondary: '#ddd', border: '#333' }) }));
jest.mock('@/api/client', () => ({ apiClient: { request: (...args: unknown[]) => mockApiRequest(...args) } }));
const confirmed = { quest: true, news: false, social: true };
const allOff = { quest: false, news: false, social: false };
const deferred = <T,>() => {
  let resolve!: (value: T) => void; let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
};
const notifyScope = () => mockScopeListeners.forEach(listener => listener());
const settle = async () => { await act(async () => { await Promise.resolve(); }); };

const mockLocalCheck = jest.fn();
jest.mock('@/services/notifications', () => ({
  checkLocalNotification: (...args: unknown[]) => mockLocalCheck(...args),
}));
const mockRequestAndRegister = jest.fn();
const mockRetryPending = jest.fn();
const mockSyncPushRegistration = jest.fn();
const mockOpenSystemSettings = jest.fn();
const mockActivatePushRegistrationSession = jest.fn();
let mockResult = {
  status: 'notDetermined',
  permission: 'notDetermined',
  token: null,
  backendSynced: false,
};

jest.mock('@/i18n/LocaleProvider', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

jest.mock('@/services/pushRegistration.native', () => ({
  activatePushRegistrationSession: (...args: unknown[]) =>
    mockActivatePushRegistrationSession(...args),
  getPushRegistrationResult: jest.fn(() => mockResult),
  requestAndRegisterPushNotifications: (...args: unknown[]) => mockRequestAndRegister(...args),
  retryPendingPushRegistration: (...args: unknown[]) => mockRetryPending(...args),
  subscribePushRegistration: jest.fn(() => jest.fn()),
  syncPushRegistration: (...args: unknown[]) => mockSyncPushRegistration(...args),
}));

jest.mock('@/utils/externalLinks', () => ({
  openSystemSettings: (...args: unknown[]) => mockOpenSystemSettings(...args),
}));

import { ApiError } from '@/api/clientErrors';
import { usePushPreferences } from '@/hooks/usePushPreferences';
import NotificationSettingsSection from '@/components/settings/NotificationSettingsSection.native';
import NotificationSettingsSectionWeb from '@/components/settings/NotificationSettingsSection.web';

const styles = {
  card: {},
  cardRow: {},
  cardIcon: {},
  cardText: {},
  cardTitle: {},
  cardMeta: {},
  sectionTitle: {},
};
const colors = {
  border: '#000',
  primaryDark: '#000',
  primaryText: '#000',
  surface: '#fff',
};

describe('NotificationSettingsSection', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockOwner = '7'; mockGeneration = 1; mockMark = 1; mockAuthReady = true;
    mockApiRequest.mockReset();
    mockApiRequest.mockImplementation(async (_endpoint, options) => {
      options.beforeFetch();
      return confirmed;
    });
    mockResult = {
      status: 'notDetermined',
      permission: 'notDetermined',
      token: null,
      backendSynced: false,
    };
    mockSyncPushRegistration.mockImplementation(async () => mockResult);
    mockRequestAndRegister.mockResolvedValue({
      status: 'enabled',
      permission: 'enabled',
      token: 'ExponentPushToken[enabled]',
      backendSynced: true,
    });
    mockRetryPending.mockImplementation(async () => mockResult);
    mockOpenSystemSettings.mockResolvedValue(true);
  });

  it.each(['accepted', 'limited', 'unavailable'])('reports %s separately from backend retry', async outcome => {
    mockResult = { status: 'offline', permission: 'enabled', token: null, backendSynced: false };
    mockLocalCheck.mockResolvedValue(outcome);
    const view = await render(<NotificationSettingsSection styles={styles as never} colors={colors as never} />);
    const prefix = 'profile:components.settings.NotificationSettingsSection.';
    expect(view.getByText(prefix + 'testHint')).toBeTruthy();
    await fireEvent.press(view.getByLabelText(prefix + 'testA11y'));
    await settle();
    const expected = outcome === 'accepted' ? 'testAccepted' : outcome === 'limited' ? 'testLimited' : 'testFailed';
    expect(view.getByText(prefix + expected)).toBeTruthy();
    expect(mockLocalCheck).toHaveBeenCalledTimes(1);
    expect(mockRequestAndRegister).not.toHaveBeenCalled();
    expect(mockRetryPending).not.toHaveBeenCalled();
    await fireEvent.press(view.getByLabelText(prefix + 'retryAction'));
    expect(mockRetryPending).toHaveBeenCalledTimes(1);
  });

  it('redirects a local check to settings if permission was revoked', async () => {
    mockResult = { status: 'provisional', permission: 'provisional', token: null, backendSynced: true };
    mockLocalCheck.mockResolvedValue('denied');
    const view = await render(<NotificationSettingsSection styles={styles as never} colors={colors as never} />);
    const prefix = 'profile:components.settings.NotificationSettingsSection.';
    await fireEvent.press(view.getByLabelText(prefix + 'testA11y'));
    await settle();
    expect(view.queryByLabelText(prefix + 'testA11y')).toBeNull();
    await fireEvent.press(view.getByLabelText(prefix + 'openSettingsAction'));
    expect(mockOpenSystemSettings).toHaveBeenCalledTimes(1);
  });

  it('opens the OS prompt only after the user presses Enable', async () => {
    const view = await render(
      <NotificationSettingsSection styles={styles as never} colors={colors as never} />,
    );
    await act(async () => {
      await Promise.resolve();
    });

    expect(mockRequestAndRegister).not.toHaveBeenCalled();
    expect(mockActivatePushRegistrationSession).toHaveBeenCalledTimes(1);
    await fireEvent.press(view.getByLabelText(
      'profile:components.settings.NotificationSettingsSection.enableAction',
    ));
    await act(async () => {
      await Promise.resolve();
    });
    expect(mockRequestAndRegister).toHaveBeenCalledTimes(1);
  });

  it('sends a denied user to system settings instead of requesting again', async () => {
    mockResult = {
      status: 'denied',
      permission: 'denied',
      token: null,
      backendSynced: false,
    };
    const view = await render(
      <NotificationSettingsSection styles={styles as never} colors={colors as never} />,
    );
    await act(async () => {
      await Promise.resolve();
    });

    await fireEvent.press(view.getByLabelText(
      'profile:components.settings.NotificationSettingsSection.openSettingsAction',
    ));
    await act(async () => {
      await Promise.resolve();
    });

    expect(mockOpenSystemSettings).toHaveBeenCalledTimes(1);
    expect(mockRequestAndRegister).not.toHaveBeenCalled();
  });

  it('renders no notification UI on web', async () => {
    const view = await render(
      <NotificationSettingsSectionWeb styles={styles as never} colors={colors as never} />,
    );
    expect(view.toJSON()).toBeNull();
    expect(mockApiRequest).not.toHaveBeenCalled();
  });

  it.each([confirmed, allOff, { quest: true, news: true, social: false }, { quest: false, news: true, social: true }])('displays exactly the server values independently of denied OS permission: %j', async values => {
    mockResult = { status: 'denied', permission: 'denied', token: null, backendSynced: false };
    mockApiRequest.mockResolvedValue(values);
    const view = await render(<NotificationSettingsSection styles={styles as never} colors={colors as never} />);
    await settle();
    for (const [category, expected] of Object.entries(values)) expect(view.getByTestId(`push-category-${category}`).props.accessibilityState.checked).toBe(expected);
    expect(mockApiRequest).toHaveBeenCalledTimes(1);
    expect(mockApiRequest).toHaveBeenCalledWith('/user/push-preferences/', expect.objectContaining({ method: 'GET', headers: { 'X-MeTravel-Expected-Owner': '7' }, scopedMutation: true }));
    expect(mockRequestAndRegister).not.toHaveBeenCalled();
    expect(mockOpenSystemSettings).not.toHaveBeenCalled();
  });

  it('sends one explicit boolean change, retains confirmed values while saving and trusts full response only', async () => {
    const reply = deferred<typeof confirmed>();
    mockApiRequest.mockResolvedValueOnce(confirmed).mockReturnValueOnce(reply.promise);
    const view = await render(<NotificationSettingsSection styles={styles as never} colors={colors as never} />);
    await settle();
    await fireEvent.press(view.getByTestId('push-category-news'));
    expect(view.getByTestId('push-category-news').props.accessibilityState.checked).toBe(false);
    expect(view.getByTestId('push-category-quest').props.accessibilityState.disabled).toBe(true);
    await fireEvent.press(view.getByTestId('push-category-quest'));
    expect(mockApiRequest).toHaveBeenCalledTimes(2);
    expect(mockApiRequest.mock.calls[1]).toEqual(['/user/push-preferences/', expect.objectContaining({ method: 'PATCH', body: '{"news":true}', headers: { 'X-MeTravel-Expected-Owner': '7' }, scopedMutation: true, beforeFetch: expect.any(Function) })]);
    await act(async () => { reply.resolve({ quest: false, news: true, social: true }); });
    expect(view.getByTestId('push-category-news').props.accessibilityState.checked).toBe(true);
    expect(view.getByTestId('push-category-quest').props.accessibilityState.checked).toBe(false);
    expect(view.getByTestId('push-category-quest').props.accessibilityState.disabled).toBe(false);
    expect(mockRequestAndRegister).not.toHaveBeenCalled();
  });

  it.each([0, 401, 403, 409, 503])('read HTTP %s has no default switches and explicit fresh retry', async code => {
    mockApiRequest.mockRejectedValueOnce(new ApiError(code, 'failed')).mockResolvedValueOnce(confirmed);
    const hook = await renderHook(usePushPreferences);
    await settle();
    expect(hook.result.current.phase).toEqual({ kind: 'error', operation: 'read' });
    await act(async () => { hook.result.current.toggle('quest'); });
    expect(mockApiRequest).toHaveBeenCalledTimes(1);
    await act(async () => { hook.result.current.retry(); });
    expect(hook.result.current.phase).toEqual({ kind: 'ready', values: confirmed });
    expect(mockApiRequest).toHaveBeenCalledTimes(2);
  });

  it.each([0, 401, 403, 409, 503])('failed PATCH HTTP %s cannot be resent before explicit authoritative GET', async code => {
    mockApiRequest.mockResolvedValueOnce(confirmed).mockRejectedValueOnce(new ApiError(code,'failed')).mockResolvedValueOnce(allOff);
    const hook = await renderHook(usePushPreferences);
    await settle();
    const old = hook.result.current.toggle;
    await act(async () => { old('quest'); old('news'); });
    expect(hook.result.current.phase).toEqual({ kind: 'error', operation: 'write' });
    await act(async () => { old('quest'); hook.result.current.toggle('social'); });
    expect(mockApiRequest).toHaveBeenCalledTimes(2);
    const retry = hook.result.current.retry;
    await act(async () => { retry(); retry(); });
    expect(hook.result.current.phase).toEqual({ kind: 'ready', values: allOff });
    expect(mockApiRequest.mock.calls.map(([, options])=>options.method)).toEqual(['GET','PATCH','GET']);
  });

  it.each([null, {}, { quest: true, news: false }, { ...confirmed, quest: 'false' }, { ...confirmed, extra: true }])('rejects malformed or partial read %j', async value => {
    mockApiRequest.mockResolvedValueOnce(value);
    const hook = await renderHook(usePushPreferences);
    await settle();
    expect(hook.result.current.phase).toEqual({ kind: 'error', operation: 'read' });
  });

  it('rejects unconfirmed PATCH and shows retry rather than stale consent', async () => {
    mockApiRequest.mockResolvedValueOnce(confirmed).mockResolvedValueOnce(confirmed).mockResolvedValueOnce(allOff);
    const view = await render(<NotificationSettingsSection styles={styles as never} colors={colors as never} />);
    await settle();
    await fireEvent.press(view.getByTestId('push-category-quest'));
    await settle();
    expect(view.queryByTestId('push-category-quest')).toBeNull();
    await fireEvent.press(view.getByLabelText('profile:components.settings.PushPreferenceCategories.reload'));
    await settle();
    expect(view.getByTestId('push-category-quest').props.accessibilityState.checked).toBe(false);
  });

  it.each([true, false])('A→B→A late read cannot replace the final session (old resolves first: %s)', async oldFirst => {
    const old = deferred<typeof confirmed>(), b = deferred<typeof confirmed>(), latest = deferred<typeof confirmed>();
    mockApiRequest.mockReturnValueOnce(old.promise).mockReturnValueOnce(b.promise).mockReturnValueOnce(latest.promise);
    const hook = await renderHook(usePushPreferences);
    await settle();
    const requestA = mockApiRequest.mock.calls[0][1];
    await act(async () => { mockOwner = '8'; mockGeneration++; notifyScope(); });
    expect(hook.result.current.phase.kind).toBe('loading');
    await act(async () => { mockOwner = '7'; mockGeneration++; notifyScope(); });
    expect(requestA.signal.aborted).toBe(true);
    expect(() => requestA.beforeFetch()).toThrow();
    expect(mockApiRequest.mock.calls.map(([, options])=>options.headers['X-MeTravel-Expected-Owner'])).toEqual(['7','8','7']);
    if (oldFirst) await act(async () => { old.resolve(confirmed); b.reject(new ApiError(403,'denied')); });
    await act(async () => { latest.resolve(allOff); });
    expect(hook.result.current.phase).toEqual({ kind: 'ready', values: allOff });
    if (!oldFirst) await act(async () => { old.resolve(confirmed); b.reject(new ApiError(403,'denied')); });
    expect(hook.result.current.phase).toEqual({ kind: 'ready', values: allOff });
  });

  it.each([true,false])('retired write/old tap cannot affect a rotated credential (late success: %s)', async success => {
    const old = deferred<typeof confirmed>();
    mockApiRequest.mockResolvedValueOnce(confirmed).mockReturnValueOnce(old.promise).mockResolvedValueOnce(allOff);
    const hook = await renderHook(usePushPreferences);
    await settle();
    const previousTap = hook.result.current.toggle;
    await act(async () => { previousTap('news'); });
    const request = mockApiRequest.mock.calls[1][1];
    await act(async () => { mockMark++; previousTap('quest'); notifyScope(); });
    expect(request.signal.aborted).toBe(true);
    expect(() => request.beforeFetch()).toThrow();
    expect(hook.result.current.phase).toEqual({ kind: 'ready', values: allOff });
    await act(async () => { if(success) old.resolve({ ...confirmed, news: true }); else old.reject(new ApiError(409,'mismatch')); });
    expect(hook.result.current.phase).toEqual({ kind: 'ready', values: allOff });
    await act(async () => { previousTap('quest'); });
    expect(mockApiRequest.mock.calls.map(([, options])=>options.method)).toEqual(['GET','PATCH','GET']);
  });

  it('does not request unverified auth; after sign-out hides confirmed data and retires retained callbacks', async () => {
    mockAuthReady = false;
    const hook = await renderHook(usePushPreferences);
    await settle();
    expect(mockApiRequest).not.toHaveBeenCalled();
    await act(async () => { mockAuthReady = true; notifyScope(); });
    expect(hook.result.current.phase).toEqual({ kind: 'ready', values: confirmed });
    const tap = hook.result.current.toggle;
    await act(async () => { mockOwner = null; mockGeneration++; tap('quest'); notifyScope(); });
    expect(hook.result.current.phase.kind).toBe('loading');
    expect(mockApiRequest).toHaveBeenCalledTimes(1);
  });

});
