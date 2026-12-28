import { Platform } from 'react-native';
import { getDocumentAsync } from 'expo-document-picker';
import { chooseDraftText, saveDraftText } from '@/components/travel/upsert/draftTextFile';
import { downloadBlobOnWeb } from '@/utils/downloadUrlOnWeb';
import { inspectCacheEntry, listCacheDirectory, deleteAsync, shareAsync, writeAsStringAsync } from '@/utils/fileTransfer';
import { readDescriptionText } from '@/utils/descriptionTextRead';

jest.mock('expo-document-picker', () => ({ getDocumentAsync: jest.fn() }));
jest.mock('@/utils/descriptionTextRead', () => ({ readDescriptionText: jest.fn() }));
jest.mock('@/utils/downloadUrlOnWeb', () => ({ downloadBlobOnWeb: jest.fn() }));
jest.mock('@/utils/fileTransfer', () => ({
  resolveCacheDirectory: () => 'file:///cache/',
  createDirectoryAsync: jest.fn(),
  inspectCacheEntry: jest.fn(async () => ({ exists: true, isDirectory: true, modifiedMs: null })),
  listCacheDirectory: jest.fn(async () => []),
  isShareAvailable: async () => true,
  writeAsStringAsync: jest.fn(),
  shareAsync: jest.fn(),
  deleteAsync: jest.fn(),
}));

const original = Platform.OS;
const setOS = (value: string) => Object.defineProperty(Platform, 'OS', { configurable: true, value });
afterEach(() => {
  setOS(original);
  jest.clearAllMocks();
});

it('surfaces a rejected web download', async () => {
  setOS('web');
  jest.mocked(downloadBlobOnWeb).mockReturnValueOnce(false);
  await expect(saveDraftText('text', () => true)).rejects.toThrow();
  expect(downloadBlobOnWeb).toHaveBeenCalledWith(expect.any(Blob), 'metravel.txt');
});

it('cleans the temporary native export and skips share if activation changed while writing', async () => {
  setOS('android');
  let active = true;
  jest.mocked(writeAsStringAsync).mockImplementationOnce(async () => { active = false; });
  await saveDraftText('text', () => active);
  const path = jest.mocked(writeAsStringAsync).mock.calls[0][0];
  expect(shareAsync).not.toHaveBeenCalled();
  expect(deleteAsync).toHaveBeenCalledWith(path.replace('metravel.txt', ''), { idempotent: true });
});

it('shares only the native text file, then removes it', async () => {
  setOS('ios');
  await saveDraftText('text', () => true);
  expect(shareAsync).toHaveBeenCalledWith(expect.stringMatching(/\.txt$/), expect.objectContaining({ mimeType: 'text/plain' }));
  expect(deleteAsync).toHaveBeenCalledTimes(1);
});

it('drops a file read completing for a previous owner', async () => {
  let active = true;
  jest.mocked(getDocumentAsync).mockResolvedValueOnce({ canceled: false, assets: [{ uri: 'file:///a.txt', name: 'a.txt', lastModified: 1 }] });
  jest.mocked(readDescriptionText).mockImplementationOnce(async () => {
    active = false;
    return '{"format":"metravel-text-v1","fields":{"name":"private"}}';
  });
  await expect(chooseDraftText(() => active)).resolves.toBeNull();
  expect(readDescriptionText).toHaveBeenCalledTimes(1);
});

it('retains the Android handoff, reclaiming only completed old copies in our namespace', async () => {
  setOS('android');
  const old = 'copy-12345678-aaaa-bbbb-cccc-123456789012';
  const recent = old.replace('aaaa', 'bbbb');
  jest.mocked(listCacheDirectory).mockResolvedValueOnce([old, recent, '../foreign']);
  jest.mocked(inspectCacheEntry)
    .mockResolvedValueOnce({ exists: true, isDirectory: true, modifiedMs: null })
    .mockResolvedValueOnce({ exists: true, isDirectory: false, modifiedMs: Date.now() - 86400001 })
    .mockResolvedValueOnce({ exists: true, isDirectory: false, modifiedMs: Date.now() });
  await saveDraftText('text', () => true);
  expect(shareAsync).toHaveBeenCalledTimes(1);
  expect(deleteAsync).toHaveBeenCalledTimes(1);
  expect(deleteAsync).toHaveBeenCalledWith('file:///cache/metravel-text-v1/' + old + '/', { idempotent: true });
  expect(writeAsStringAsync).toHaveBeenLastCalledWith(expect.stringMatching(/\.handoff$/), '');
});
