import { Platform } from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import { readDescriptionText } from '@/utils/descriptionTextRead';
import { downloadBlobOnWeb } from '@/utils/downloadUrlOnWeb';
import { createUuidV4 } from '@/utils/uuid';
import { createDirectoryAsync, inspectCacheEntry, listCacheDirectory, deleteAsync, isShareAvailable, resolveCacheDirectory, shareAsync, writeAsStringAsync } from '@/utils/fileTransfer';
import { parseDraftText } from '@/components/travel/upsert/draftTextCopy';

export async function chooseDraftText(current: () => boolean) {
  if (!current()) return null;
  const result = await DocumentPicker.getDocumentAsync({
    type: 'text/plain', multiple: false, copyToCacheDirectory: true, base64: false,
  });
  if (!current() || result.canceled || !result.assets[0]) return null;
  const text = await readDescriptionText(result.assets[0]);
  return current() ? parseDraftText(text) : null;
}

// Android acknowledges the chooser before the receiver reads its content URI.
// Reclaim only our own completed handoffs on the next export, with a full
// day's grace after completion or a crash.
const SHARE_LIMIT = 12;
const OWNED_DIR = /^copy-[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
let sharing = false;

async function prepareAndroidCache(cache: string, current: () => boolean) {
  const root = cache + 'metravel-text-v1/';
  const info = await inspectCacheEntry(root);
  if (!current()) return null;
  if (!info.exists) await createDirectoryAsync(root);
  else if (!info.isDirectory) throw new Error('Invalid cache');
  if (!current()) return null;
  const entries = (await listCacheDirectory(root)).filter(name => OWNED_DIR.test(name));
  let count = entries.length;
  for (const name of entries.slice(0, SHARE_LIMIT)) {
    if (!current()) return null;
    const directory = root + name + '/';
    const marker = await inspectCacheEntry(directory + '.handoff');
    if (!current()) return null;
    if (!marker.exists) {
      await writeAsStringAsync(directory + '.handoff', '');
    } else if (!marker.isDirectory && marker.modifiedMs && marker.modifiedMs > 0 &&
        Date.now() - marker.modifiedMs >= 86400000) {
      await deleteAsync(directory, { idempotent: true });
      count--;
    }
  }
  if (count >= SHARE_LIMIT) throw new Error('Cache full');
  return root;
}

export async function saveDraftText(text: string, current: () => boolean) {
  if (!current()) return;
  if (Platform.OS === 'web') {
    if (!downloadBlobOnWeb(new Blob([text], { type: 'text/plain;charset=utf-8' }), 'metravel.txt')) {
      throw new Error('Download unavailable');
    }
    return;
  }
  if (sharing) throw new Error('Share in progress');
  sharing = true;
  try {
    const cache = resolveCacheDirectory(true);
    if (!cache || !await isShareAvailable()) throw new Error('Sharing unavailable');
    if (!current()) return;
    const android = Platform.OS === 'android';
    const base = cache.replace(/\/+$/, '') + '/';
    const root = android ? await prepareAndroidCache(base, current) : base;
    if (!root || !current()) return;
    const directory = root + 'copy-' + createUuidV4() + '/';
    await createDirectoryAsync(directory);
    let attempted = false;
    try {
      if (!current()) return;
      const path = directory + 'metravel.txt';
      await writeAsStringAsync(path, text);
      if (!current()) return;
      attempted = true;
      await shareAsync(path, { mimeType: 'text/plain', UTI: 'public.plain-text' });
    } finally {
      if (android && attempted) await writeAsStringAsync(directory + '.handoff', '');
      else await deleteAsync(directory, { idempotent: true });
    }
  } finally {
    sharing = false;
  }
}
