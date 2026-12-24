// Native provider is synthetic; no real OS enrollment, secure storage or secrets.
import { renderHook, act, waitFor } from '@testing-library/react-native';
import { AppState, Platform } from 'react-native';
import type { SecureItemRead } from '@/utils/secureStorage';

const originalPlatform = Platform.OS;
const mockRead = jest.fn<Promise<SecureItemRead>, [string]>();
const mockSet = jest.fn();
const mockRemove = jest.fn();
const mockHardware = jest.fn();
const mockEnrolled = jest.fn();
const mockTypes = jest.fn();
const mockAuthenticateAsync = jest.fn();
let mockScopeKey: string | null = 'A1';
let mockStored: string | null = null;
jest.mock('@/utils/catalogMatchScope', () => ({ getCatalogMatchScopeKey: () => mockScopeKey }));
jest.mock('@/utils/secureStorage', () => ({
  readSecureItem: (...args: [string]) => mockRead(...args),
  setSecureItem: (...args: unknown[]) => mockSet(...args),
  removeSecureItem: (...args: unknown[]) => mockRemove(...args),
}));
jest.mock('expo-local-authentication', () => ({
  hasHardwareAsync: () => mockHardware(), isEnrolledAsync: () => mockEnrolled(),
  supportedAuthenticationTypesAsync: () => mockTypes(), authenticateAsync: (options: unknown) => mockAuthenticateAsync(options),
}));
import { useBiometricAuth, resolveBiometricPreference } from '@/hooks/useBiometricAuth';

const never = () => new Promise<never>(() => {});
const drain = async () => { await act(async () => { for(let i=0;i<10;i++) await Promise.resolve(); }); };

describe('useBiometricAuth', () => {
  beforeEach(() => {
    // @ts-ignore synthetic native fixture
    Platform.OS = 'ios';
    mockScopeKey='A1'; mockStored=null;
    mockRead.mockReset().mockImplementation(async()=>({value: mockStored, unavailable:false}));
    mockSet.mockReset().mockImplementation(async (_key,value)=>{mockStored=value;});
    mockRemove.mockReset().mockImplementation(async()=>{mockStored=null;});
    mockHardware.mockReset().mockResolvedValue(true); mockEnrolled.mockReset().mockResolvedValue(true);
    mockTypes.mockReset().mockResolvedValue([1]); mockAuthenticateAsync.mockReset().mockResolvedValue({success:true});
  });
  afterEach(() => {
    jest.clearAllMocks(); jest.useRealTimers();
    // @ts-ignore synthetic platform restored
    Platform.OS = originalPlatform;
  });

  it('distinguishes confirmed disabled, enabled and unknown secure values', () => {
    expect(resolveBiometricPreference({value:null,unavailable:false})).toBe('disabled');
    expect(resolveBiometricPreference({value:'false',unavailable:false})).toBe('disabled');
    expect(resolveBiometricPreference({value:'true',unavailable:false})).toBe('enabled');
    expect(resolveBiometricPreference({value:null,unavailable:true})).toBe('unknown');
    expect(resolveBiometricPreference({value:'bad',unavailable:false})).toBe('unknown');
  });
  it('web remains a no-op and never reads secure preference or OS hardware', async () => {
    // @ts-ignore synthetic web
    Platform.OS='web';
    const { result } = await renderHook(()=>useBiometricAuth());
    await waitFor(()=>expect(result.current.isChecking).toBe(false));
    expect(result.current.preference).toBe('disabled');
    expect(result.current.isAvailable).toBe(false);
    expect(await result.current.authenticate()).toBe(false);
    expect(mockRead).not.toHaveBeenCalled(); expect(mockHardware).not.toHaveBeenCalled(); expect(mockAuthenticateAsync).not.toHaveBeenCalled();
  });
  it('publishes known enabled even while hardware hangs; hardware timeout stays unknown', async () => {
    jest.useFakeTimers(); mockStored='true'; mockHardware.mockImplementation(never);
    const {result}=await renderHook(()=>useBiometricAuth()); await drain();
    expect(result.current.preference).toBe('enabled'); expect(result.current.isEnabled).toBe(true);
    expect(result.current.hardware).toBe('checking');
    await act(async()=>{jest.advanceTimersByTime(3000);}); await drain();
    expect(result.current.preference).toBe('enabled'); expect(result.current.hardware).toBe('unknown');
  });
  it('informational supported types timeout does not block ready enrollment', async () => {
    jest.useFakeTimers(); mockStored='true'; mockTypes.mockImplementation(never);
    const {result}=await renderHook(()=>useBiometricAuth()); await drain();
    expect(result.current.preference).toBe('enabled'); expect(result.current.hardware).toBe('ready');
    await act(async()=>{jest.advanceTimersByTime(3000);}); await drain();
    expect(result.current.hardware).toBe('ready'); expect(result.current.supportedTypes).toEqual([]);
  });
  it('failed read and timeout are unknown; explicit retry can recover a confirmed preference', async () => {
    jest.useFakeTimers(); mockRead.mockResolvedValueOnce({value:null,unavailable:true}).mockImplementationOnce(never);
    const {result}=await renderHook(()=>useBiometricAuth()); await drain();
    expect(result.current.preference).toBe('unknown');
    await act(async()=>{void result.current.recheck();}); await drain();
    expect(result.current.preference).toBe('checking');
    await act(async()=>{jest.advanceTimersByTime(3000);}); await drain();
    expect(result.current.preference).toBe('unknown');
    mockStored='true'; await act(async()=>{await result.current.recheck();});
    expect(result.current.preference).toBe('enabled');
    expect(mockSet).not.toHaveBeenCalled(); expect(mockRemove).not.toHaveBeenCalled();
  });
  it('rechecks enrollment on return from system settings and never disables opted-in preference', async () => {
    const listeners: Array<(state: string)=>void> = [];
    const spy = jest.spyOn(AppState,'addEventListener').mockImplementation((_event,listener:any)=>{listeners.push(listener);return { remove:jest.fn() } as any;});
    try {
      mockStored='true'; const {result}=await renderHook(()=>useBiometricAuth());
      await waitFor(()=>expect(result.current.hardware).toBe('ready'));
      mockEnrolled.mockResolvedValue(false);
      await act(async()=>{listeners.forEach(l=>{l('background'); l('active');});});
      await waitFor(()=>expect(result.current.hardware).toBe('unavailable'));
      expect(result.current.preference).toBe('enabled'); expect(result.current.isEnabled).toBe(true); expect(result.current.isEnrolled).toBe(false);
      expect(mockRemove).not.toHaveBeenCalled();
    } finally {spy.mockRestore();}
  });
  it('serializes OS prompts across hook instances; stale A→B→A success is rejected', async () => {
    let answer!: (result:{success:boolean})=>void;
    mockAuthenticateAsync.mockImplementationOnce(()=>new Promise(resolve=>{answer=resolve;}));
    const first=await renderHook(()=>useBiometricAuth()), second=await renderHook(()=>useBiometricAuth());
    let pending!: Promise<boolean>;
    await act(async()=>{pending=first.result.current.authenticate();});
    expect(await second.result.current.authenticate()).toBe(false);
    expect(mockAuthenticateAsync).toHaveBeenCalledTimes(1);
    mockScopeKey='B1'; mockScopeKey='A2'; answer({success:true});
    await expect(pending).resolves.toBe(false);
    expect(await second.result.current.authenticate()).toBe(true);
    expect(mockAuthenticateAsync).toHaveBeenCalledTimes(2);
  });
  it('does not enable preference on stale OS authentication, explicit same-owner enable/disable persists', async () => {
    let answer!: (result:{success:boolean})=>void;
    mockAuthenticateAsync.mockImplementationOnce(()=>new Promise(resolve=>{answer=resolve;}));
    const {result}=await renderHook(()=>useBiometricAuth()); await waitFor(()=>expect(result.current.hardware).toBe('ready'));
    let pending!: Promise<void>;
    await act(async()=>{pending=result.current.enable();});
    mockScopeKey='B1'; answer({success:true}); await act(async()=>{await pending;});
    expect(mockSet).not.toHaveBeenCalled();
    await act(async()=>{await result.current.enable();}); await waitFor(()=>expect(result.current.preference).toBe('enabled'));
    expect(mockSet).toHaveBeenCalledWith('biometric_auth_enabled','true');
    await act(async()=>{await result.current.disable();}); await waitFor(()=>expect(result.current.preference).toBe('disabled'));
    expect(mockRemove).toHaveBeenCalledWith('biometric_auth_enabled');
  });
});
