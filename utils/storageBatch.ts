// src/utils/storageBatch.ts
// ✅ FIX-004: Утилиты для батчинга операций AsyncStorage
// Оптимизирует производительность за счет группировки операций

import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

// On web AsyncStorage is backed by localStorage, which throws in iOS Safari
// Private mode. These values (userName/userId/avatar) are non-critical UI
// metadata, but setStorageBatch is awaited inside the login flow — letting it
// throw would fail an otherwise successful login. Keep a per-session in-memory
// fallback so writes never throw on web and reads still return the values.
const isWeb = (): boolean => Platform.OS === 'web';
type WebMetadataOverride = { value: string | null };
const webMemoryBatch = new Map<string, WebMetadataOverride>();
// One FIFO for web storage ensures an older asynchronous completion cannot
// resurrect metadata after a newer write/delete. Latest intent shadows reads
// immediately; only its own successful persistence retires the override.
let webStorageTail: Promise<void> = Promise.resolve();
function enqueueWebStorage<T>(work: () => Promise<T>): Promise<T> {
  const result = webStorageTail.then(work);
  webStorageTail = result.then(() => undefined, () => undefined);
  return result;
}
function stageWebMetadata(items: ReadonlyArray<readonly [string, string | null]>) {
  return items.map(([key, value]) => {
    const override = { value };
    webMemoryBatch.set(key, override);
    return [key, override] as const;
  });
}
function retirePersistedOverrides(entries: ReadonlyArray<readonly [string, WebMetadataOverride]>) {
  for (const [key, override] of entries) if (webMemoryBatch.get(key) === override) webMemoryBatch.delete(key);
}
function webMetadataValue(key: string, persistent: string | null): string | null {
  const override = webMemoryBatch.get(key);
  return override ? override.value : persistent;
}

/**
 * Получает несколько значений из AsyncStorage за один запрос
 * @param keys - Массив ключей для получения
 * @returns Объект с парами ключ-значение
 */
export async function getStorageBatch(keys: string[]): Promise<Record<string, string | null>> {
  if (!keys || keys.length === 0) {
    return {};
  }

  const web = isWeb();
  const read = async () => {
    try {
      const pairs = await AsyncStorage.multiGet(keys);
      const result: Record<string, string | null> = {};
      keys.forEach(key => { result[key] = null; });
      pairs.forEach(([key, value]) => { result[key] = value ?? null; });
      if (web) keys.forEach(key => { result[key] = webMetadataValue(key, result[key]); });
      return result;
    } catch (error) {
      if (__DEV__) console.error('Error in getStorageBatch:', error);
      const result: Record<string, string | null> = {};
      keys.forEach(key => { result[key] = web ? webMetadataValue(key, null) : null; });
      return result;
    }
  };
  return web ? enqueueWebStorage(read) : read();
}

/**
 * Сохраняет несколько значений в AsyncStorage за один запрос
 * @param items - Массив пар [ключ, значение]
 */
export async function setStorageBatch(items: Array<[string, string]>): Promise<void> {
  if (!items || items.length === 0) {
    return;
  }

  if (isWeb()) {
    const requested = items.map(([key, value]) => [key, value] as [string, string]);
    const staged = stageWebMetadata(requested);
    return enqueueWebStorage(async () => {
      try {
        await AsyncStorage.multiSet(requested);
        retirePersistedOverrides(staged);
      } catch { /* session-only metadata remains authoritative on failed write */ }
    });
  }
  try { await AsyncStorage.multiSet(items); }
  catch (error) {
    if (__DEV__) console.error('Error in setStorageBatch:', error);
    throw error;
  }
}

/**
 * Удаляет несколько значений из AsyncStorage за один запрос
 * @param keys - Массив ключей для удаления
 */
export async function removeStorageBatch(keys: string[]): Promise<void> {
  if (!keys || keys.length === 0) {
    return;
  }

  if (isWeb()) {
    const requested = [...keys];
    const staged = stageWebMetadata(requested.map(key => [key, null]));
    return enqueueWebStorage(async () => {
      try {
        await AsyncStorage.multiRemove(requested);
        retirePersistedOverrides(staged);
      } catch (error) {
        if (__DEV__) console.error('Error in removeStorageBatch:', error);
        // Explicit tombstone wins over old readable persistent metadata.
      }
    });
  }
  try { await AsyncStorage.multiRemove(keys); }
  catch (error) {
    if (__DEV__) console.error('Error in removeStorageBatch:', error);
  }
}

/**
 * Получает все ключи из AsyncStorage
 * @returns Массив ключей
 */
export async function getAllStorageKeys(): Promise<string[]> {
  try {
    const keys = await AsyncStorage.getAllKeys();
    return Array.isArray(keys) ? [...keys] : [];
  } catch (error) {
    if (__DEV__) {
      console.error('Error in getAllStorageKeys:', error);
    }
    return [];
  }
}

/**
 * Очищает все данные из AsyncStorage
 */
export async function clearAllStorage(): Promise<void> {
  const web = isWeb();
  const previous = web ? Array.from(webMemoryBatch.entries()) : [];
  const clear = async () => {
    try {
      await AsyncStorage.clear();
      if (web) retirePersistedOverrides(previous);
    } catch (error) {
      if (__DEV__) console.error('Error in clearAllStorage:', error);
      throw error;
    }
  };
  return web ? enqueueWebStorage(clear) : clear();
}
