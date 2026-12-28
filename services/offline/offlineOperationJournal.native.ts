import AsyncStorage from '@react-native-async-storage/async-storage';
import type { OfflineOperationJournal, OfflineResumeEntry } from './offlineOperationJournal.types';

const KEY = 'offline-operations:v1';

function safeSegment(value: string) {
  try {
    const decoded = decodeURIComponent(value);
    return decoded !== '.' && decoded !== '..' && !/[/?#\\]/.test(decoded)
      && [...decoded].every(character => character.charCodeAt(0) >= 32);
  } catch { return false; }
}

function validated(value: unknown): OfflineResumeEntry | null {
  if (!value || typeof value !== 'object') return null;
  const entry = value as Partial<OfflineResumeEntry>;
  if (typeof entry.sourceId !== 'string' || entry.sourceId.length > 200 || !entry.sourceId || !safeSegment(entry.sourceId)
    || typeof entry.route !== 'string' || entry.route.length > 1024
    || typeof entry.title !== 'string' || !entry.title || entry.title.length > 240
    || typeof entry.startedAt !== 'number' || !Number.isFinite(entry.startedAt)
    || typeof entry.includePhotos !== 'boolean'
    || entry.key !== `${entry.type}:${entry.sourceId}`) return null;
  const parts = entry.route.split('/');
  if (parts.shift() !== '' || !parts.every(part => part && safeSegment(part))) return null;
  const validRoute = entry.type === 'travel' ? parts.length === 2 && parts[0] === 'travels'
    : entry.type === 'article' ? parts.length === 2 && parts[0] === 'article'
      : entry.type === 'quest' ? parts.length === 3 && parts[0] === 'quests' && decodeURIComponent(parts[2]) === entry.sourceId
        : entry.type === 'game' && entry.sourceId === 'road' && entry.route === '/games';
  if (!validRoute) return null;
  // Do not copy any unknown fields (tokens, request payloads, response bodies).
  const operationId = typeof entry.operationId === 'string'
    && /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(entry.operationId)
    ? entry.operationId : undefined;
  return { ...(operationId && { operationId }), key: entry.key, type: entry.type!, sourceId: entry.sourceId, route: entry.route,
    title: entry.title, startedAt: entry.startedAt, includePhotos: entry.includePhotos };
}

const offlineOperationJournal: OfflineOperationJournal = {
  async reconcile(entry) {
    // Defer until hydration, after both catalog and operations are initialized.
    const { offlineCatalog } = await import('./offlineCatalog');
    return offlineCatalog.reconcileOperation(entry);
  },
  async read() {
    const raw = await AsyncStorage.getItem(KEY);
    if (!raw) return [];
    try {
      const entries: unknown = JSON.parse(raw);
      return Array.isArray(entries) ? entries.map(validated).filter((entry): entry is OfflineResumeEntry => Boolean(entry)) : [];
    } catch { return []; }
  },
  async write(entries) {
    await AsyncStorage.setItem(KEY, JSON.stringify(entries.map(validated).filter(Boolean)));
  },
};

export default offlineOperationJournal;
