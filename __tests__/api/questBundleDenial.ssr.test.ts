/** @jest-environment node */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { readQuestBundleDenial, recordQuestBundleDenial, withQuestBundleValidation } from '@/services/offline/questBundleDenial';

jest.mock('react-native', () => ({ Platform: { OS: 'web' } }));
jest.mock('@react-native-async-storage/async-storage', () => ({ __esModule: true, default: { getItem: jest.fn(), setItem: jest.fn(), getAllKeys: jest.fn(), removeItem: jest.fn() } }));
jest.mock('@/services/offline/offlineCatalog', () => ({ offlineCatalog: { hasPublicQuestPackageForValidation: jest.fn() } }));
jest.mock('@/api/activeQueryClient', () => ({ getActiveQueryClient: () => null }));

test('SSR has no client offline package and does not consult or mutate its durable marker namespace', async () => {
  // Shared Jest setup installs a lightweight window even in node. Remove
  // that test-only global for the actual server branch, then restore it.
  const platform = require('react-native').Platform;
  const previousOS = platform.OS;
  platform.OS = 'web';
  const fakeWindow = globalThis.window;
  delete (globalThis as any).window;
  try {
  expect(typeof window).toBe('undefined');
  const result = await withQuestBundleValidation('public-quest', async validation => {
    await validation.denied({ status: 426, data: { code: 'quest_client_upgrade_required', minimum_protocol: 2 } });
    await validation.transient();
    await validation.live('public-quest');
    return 'live';
  });
  expect(result).toBe('live');
  await recordQuestBundleDenial('public-quest', { status: 403 });
  expect(await readQuestBundleDenial('public-quest')).toBeNull();
  expect(AsyncStorage.getItem).not.toHaveBeenCalled();
  expect(AsyncStorage.setItem).not.toHaveBeenCalled();
  expect(AsyncStorage.getAllKeys).not.toHaveBeenCalled();
  expect(AsyncStorage.removeItem).not.toHaveBeenCalled();
  } finally { globalThis.window = fakeWindow; platform.OS = previousOS; }
});
