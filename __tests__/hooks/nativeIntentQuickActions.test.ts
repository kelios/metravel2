import { createURL } from 'expo-linking';
import { Linking, Platform } from 'react-native';
import { redirectSystemPath } from '@/app/+native-intent';
import { resolveIncomingAppLink } from '@/utils/incomingAppLinkFallback';

jest.mock('expo-linking', () => ({ createURL: jest.fn() }));
jest.mock('@/utils/externalLinks', () => ({ openSiteUrlInSystemBrowser: jest.fn() }));
jest.mock('@/utils/confirmAction', () => ({ confirmAction: jest.fn() }));
jest.mock('@/utils/toast', () => ({ showToast: jest.fn() }));

describe('iOS shortcut launch options', () => {
  const original = Platform.OS;
  const originalGetInitialURL = Linking.getInitialURL;
  const root = 'metravel:///';
  const coldStart = (path = root) => redirectSystemPath({ path, initial: true });

  beforeEach(() => {
    Object.defineProperty(Platform, 'OS', { configurable: true, value: 'ios' });
    jest.mocked(createURL).mockReturnValue(root);
    Linking.getInitialURL = jest.fn().mockResolvedValue(null);
  });

  afterEach(() => {
    Object.defineProperty(Platform, 'OS', { configurable: true, value: original });
    Linking.getInitialURL = originalGetInitialURL;
    jest.useRealTimers();
  });

  it.each(['search', 'map', 'favorites'])('restores a cold %s shortcut', async target => {
    jest.mocked(Linking.getInitialURL).mockResolvedValue(root + target);
    expect(await coldStart()).toBe('/' + target);
    expect(Linking.getInitialURL).toHaveBeenCalledTimes(1);
  });

  it.each([null, 'metravel:///messages', 'metravel:///map?zoom=1', 'https://metravel.by/map'])(
    'keeps the original root if the launch URL is %s', async url => {
      jest.mocked(Linking.getInitialURL).mockResolvedValue(url);
      expect(await coldStart()).toBe(resolveIncomingAppLink(root));
    },
  );

  it('uses the same fallback path as Expo Router if scheme resolution fails', async () => {
    jest.mocked(createURL).mockImplementationOnce(() => { throw new Error('no scheme'); });
    jest.mocked(Linking.getInitialURL).mockResolvedValue('metravel:///map');
    expect(await coldStart('/')).toBe('/map');
  });

  it('keeps the original root on native failure', async () => {
    jest.mocked(Linking.getInitialURL).mockRejectedValue(new Error('unavailable'));
    expect(await coldStart()).toBe(resolveIncomingAppLink(root));
  });

  it('bounds time waiting for the native module', async () => {
    jest.useFakeTimers();
    jest.mocked(Linking.getInitialURL).mockReturnValue(new Promise(() => undefined));
    const result = coldStart();
    await jest.advanceTimersByTimeAsync(300);
    expect(await result).toBe(resolveIncomingAppLink(root));
  });

  it('leaves explicit links, warm events and Android synchronous', () => {
    expect(coldStart('metravel:///search')).toBe('/search');
    expect(redirectSystemPath({ path: root, initial: false })).toBe(resolveIncomingAppLink(root));
    Object.defineProperty(Platform, 'OS', { configurable: true, value: 'android' });
    expect(coldStart()).toBe(resolveIncomingAppLink(root));
    expect(Linking.getInitialURL).not.toHaveBeenCalled();
  });
});
