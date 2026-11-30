import { Platform } from 'react-native';

import { createAppVersionInfo, getAppVersionInfo } from '@/utils';

jest.mock('expo-constants', () => ({
  __esModule: true,
  default: {
    expoConfig: {
      version: '9.9.9',
      ios: { buildNumber: '15', bundleIdentifier: 'by.metravel.app' },
    },
  },
}));

describe('appVersion', () => {
  it('formats Android version with versionCode and package', () => {
    const info = createAppVersionInfo(
      {
        expoConfig: {
          version: '1.2.3',
          android: {
            package: 'by.metravel.app',
            versionCode: 42,
          },
        },
      },
      'android',
      false
    );

    expect(info).toEqual({
      appVersion: '1.2.3',
      buildVersion: '42',
      displayVersion: 'Android 1.2.3 · сборка 42 · release',
      packageName: 'by.metravel.app',
      platformLabel: 'Android',
    });
  });

  it('prefers native version values when available', () => {
    const info = createAppVersionInfo(
      {
        nativeAppVersion: '2.0.0',
        nativeBuildVersion: '77',
        expoConfig: {
          version: '1.2.3',
          android: {
            versionCode: 42,
          },
        },
      },
      'android',
      true
    );

    expect(info.displayVersion).toBe('Android 2.0.0 · сборка 77 · dev');
  });

  it('formats web without a native build number', () => {
    const info = createAppVersionInfo(
      {
        expoConfig: {
          version: '1.2.3',
        },
      },
      'web',
      false
    );

    expect(info.displayVersion).toBe('Web 1.2.3 · release');
    expect(info.buildVersion).toBeUndefined();
  });

  it('uses the independent release version on web and Expo metadata on iOS', () => {
    const original = Object.getOwnPropertyDescriptor(Platform, 'OS')!;
    try {
      Object.defineProperty(Platform, 'OS', { configurable: true, value: 'web' });
      expect(getAppVersionInfo().displayVersion).toBe(`Web 1.0.6 · ${__DEV__ ? 'dev' : 'release'}`);
      Object.defineProperty(Platform, 'OS', { configurable: true, value: 'ios' });
      expect(getAppVersionInfo()).toMatchObject({ appVersion: '9.9.9', buildVersion: '15', platformLabel: 'iOS' });
    } finally { Object.defineProperty(Platform, 'OS', original); }
  });
});
