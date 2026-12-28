import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { AppState, Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import isEqual from 'fast-deep-equal';
import type { TravelFormData } from '@/types/types';
import { addPageHideListener, addVisibilityChangeListener } from '@/utils/beforeunloadGuard';
import { normalizeTravelId } from '@/utils/travelFormUtils';
import { createDraftJournal, DRAFT_DAY_MS, isDraftExpired, retentionOf, type DraftRetention } from '@/utils/draftJournal';

const useCommittedLayoutEffect = Platform.OS === 'web' && typeof window === 'undefined' ? useEffect : useLayoutEffect;
const draftStorage = { read: getStorageItem, write: setStorageItem, remove: removeStorageItem };

function ownEnumerableDataEntries(value: object): Array<[string, unknown]> | null {
  try {
    return Object.entries(Object.getOwnPropertyDescriptors(value))
      .filter(([, descriptor]) => descriptor.enumerable && 'value' in descriptor)
      .map(([key, descriptor]) => [key, descriptor.value]);
  } catch {
    // Proxies and host objects may reject descriptor inspection. They are
    // runtime-only values and must not make draft persistence fail.
    return null;
  }
}

function stripUndefinedDeep(value: unknown, ancestors = new WeakSet<object>()): unknown {
  if (Array.isArray(value)) {
    if (ancestors.has(value)) return undefined;
    const entries = ownEnumerableDataEntries(value);
    if (!entries) return undefined;
    ancestors.add(value);
    try {
      return entries
        .filter(([key]) => /^\d+$/.test(key))
        .sort(([left], [right]) => Number(left) - Number(right))
        .map(([, entryValue]) => stripUndefinedDeep(entryValue, ancestors))
        .filter(v => v !== undefined);
    } finally {
      ancestors.delete(value);
    }
  }

  if (value && typeof value === 'object') {
    if (ancestors.has(value)) return undefined;
    const entries = ownEnumerableDataEntries(value);
    if (!entries) return undefined;
    ancestors.add(value);
    try {
      const normalizedEntries = entries
        .map(([k, v]) => [k, stripUndefinedDeep(v, ancestors)] as const)
        .filter(([, v]) => v !== undefined);
      return Object.fromEntries(normalizedEntries);
    } finally {
      ancestors.delete(value);
    }
  }

  return value;
}

// --- Смысловое сравнение черновика с текущими данными -----------------------
// Черновик и серверные данные проходят разные пайплайны нормализации (GET →
// transformTravelToFormData vs upsert-ответ → applySavedData), поэтому полный
// deep-equal всей формы даёт ложные расхождения на серверном шуме: updated_at,
// slug, эхо-поля, id/картинки маркеров, число-vs-строка year и т.п. Диалог
// «восстановить черновик?» должен появляться только когда отличаются поля,
// которые реально редактирует пользователь — сравниваем канонизированную
// проекцию только этих полей.

const DRAFT_TEXT_FIELDS = [
  'name',
  'description',
  'meta_description',
  'plus',
  'minus',
  'recommendation',
  'youtube_link',
  'budget',
  'year',
  'number_peoples',
  'number_days',
  'visitedDate',
] as const;

// Порядок в мультиселектах не несёт смысла — сортируем.
const DRAFT_ID_LIST_FIELDS = [
  'categories',
  'transports',
  'complexity',
  'companions',
  'over_nights_stay',
  'month',
  'countries',
  'cities',
] as const;

const isTransientLocalUrl = (value: string): boolean =>
  /^(blob:|data:|file:|content:|ph:|assets-library:)/i.test(value);

function comparableText(value: unknown): string | undefined {
  if (value == null) return undefined;
  if (typeof value === 'boolean') return String(value);
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : undefined;
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  if (!trimmed || trimmed.startsWith('__draft_placeholder__')) return undefined;
  return trimmed;
}

function comparableIdList(value: unknown): string[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const ids = value
    .map((item) => {
      if (item == null) return null;
      if (typeof item === 'object') {
        const rec = item as Record<string, unknown>;
        const raw = rec.id ?? rec.pk ?? rec.value ?? rec.country_id;
        return raw == null ? null : String(raw).trim();
      }
      const str = String(item).trim();
      return str || null;
    })
    .filter((id): id is string => Boolean(id))
    .sort();
  return ids.length > 0 ? ids : undefined;
}

const comparableCoord = (value: unknown): number | undefined => {
  const num = typeof value === 'number' ? value : Number(String(value ?? '').trim());
  // ~6 знаков — сантиметровая точность; хвосты float/строковых конверсий не считаются правкой.
  return Number.isFinite(num) ? Math.round(num * 1e6) / 1e6 : undefined;
};

// IDs assigned by the server, transient local previews and the article cover
// fallback are not author-owned point-image identities. Persisted point images
// and country IDs are editable and must participate in recovery.
const TRANSIENT_POINT_IMAGE = Symbol('transient-point-image');

type ComparableMarker = {
  lat?: number;
  lng?: number;
  address?: string;
  categories?: string[];
  country?: string;
  image?: string | typeof TRANSIENT_POINT_IMAGE;
};

function comparableCountry(value: unknown): string | undefined {
  const raw = value && typeof value === 'object' ? (value as Record<string, unknown>).id : value;
  const id = Number(raw);
  return Number.isSafeInteger(id) && id > 0 ? String(id) : undefined;
}

function comparableMarkers(value: unknown, cover: Set<string>): ComparableMarker[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const markers = value
    .filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object')
    .map((marker): ComparableMarker => {
      const image = typeof marker.image === 'string' ? marker.image.trim() : '';
      const normalizedImage = image ? stripUrlOrigin(image) : undefined;
      return {
        lat: comparableCoord(marker.lat),
        lng: comparableCoord(marker.lng),
        address: comparableText(marker.address),
        categories: comparableIdList(marker.categories),
        country: comparableCountry(marker.country_id ?? marker.country),
        image: isTransientLocalUrl(image) ? TRANSIENT_POINT_IMAGE : normalizedImage && !cover.has(normalizedImage) ? normalizedImage : undefined,
      };
    });
  return markers.length > 0 ? markers : undefined;
}

// Order and caption are author edits, independent of server thumb/origin noise.
function comparableGallery(value: unknown): Array<{ identity: string; caption?: string }> | undefined {
  if (!Array.isArray(value)) return undefined;
  const items = value.flatMap((item) => {
    if (typeof item === 'string') {
      const url = comparableCover(item);
      return url ? [{ identity: url, caption: undefined }] : [];
    }
    if (item && typeof item === 'object') {
      const rec = item as Record<string, unknown>;
      const url = comparableCover(rec.url);
      const identity = comparableText(rec.id) ?? url;
      return identity ? [{ identity, caption: comparableText(rec.caption) }] : [];
    }
    return [];
  });
  return items.length > 0 ? items : undefined;
}

function stripUrlOrigin(url: string): string {
  return url.replace(/^https?:\/\/[^/]+/i, '');
}

function comparableCover(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  if (!trimmed || isTransientLocalUrl(trimmed)) return undefined;
  return stripUrlOrigin(trimmed);
}

export function extractDraftComparable(data: unknown): Record<string, unknown> {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return {};
  const rec = data as Record<string, unknown>;
  const result: Record<string, unknown> = {};

  for (const field of DRAFT_TEXT_FIELDS) {
    const normalized = comparableText(rec[field]);
    if (normalized !== undefined) result[field] = normalized;
  }
  for (const field of DRAFT_ID_LIST_FIELDS) {
    const normalized = comparableIdList(rec[field]);
    if (normalized !== undefined) result[field] = normalized;
  }

  const coverCandidates = new Set([comparableCover(rec.travel_image_thumb_url), comparableCover(rec.travel_image_thumb_small_url)]
    .filter((candidate): candidate is string => Boolean(candidate)));
  const markers = comparableMarkers(rec.coordsMeTravel, coverCandidates);
  if (markers !== undefined) result.coordsMeTravel = markers;

  const gallery = comparableGallery(rec.gallery);
  if (gallery !== undefined) result.gallery = gallery;

  const cover = comparableCover(rec.travel_image_thumb_url);
  if (cover !== undefined) result.travel_image_thumb_url = cover;

  if (typeof rec.visa === 'boolean' && rec.visa) result.visa = true;

  return result;
}

function areDraftsEquivalent(left: unknown, right: unknown): boolean {
  const leftComparable = extractDraftComparable(left);
  const rightComparable = extractDraftComparable(right);
  const leftMarkers = leftComparable.coordsMeTravel as ComparableMarker[] | undefined;
  const rightMarkers = rightComparable.coordsMeTravel as ComparableMarker[] | undefined;
  // A local preview cannot be restored after a reload; do not turn its server
  // replacement into a phantom draft. A durable URL or explicit removal still
  // compares normally when neither side is transient.
  if (leftMarkers && rightMarkers && leftMarkers.length === rightMarkers.length) {
    leftMarkers.forEach((marker, index) => {
      const other = rightMarkers[index];
      if (marker.image === TRANSIENT_POINT_IMAGE || other.image === TRANSIENT_POINT_IMAGE) {
        marker.image = undefined;
        other.image = undefined;
      }
    });
  }
  return isEqual(leftComparable, rightComparable);
}

const DRAFT_STORAGE_KEY = 'metravel_travel_draft';
const DRAFT_DEBOUNCE_MS = 2000;

interface TravelDraftKeyInput {
  ownerId: string | null;
  travelId: string | null;
  isNew: boolean;
  newDraftKind?: 'note';
  newDraftScope?: string;
}

function draftKeySuffix({ travelId, isNew, newDraftKind, newDraftScope }: TravelDraftKeyInput): string | null {
  if (isNew) {
    // The reserved note suffix cannot also be a custom scope.
    if (newDraftScope === 'note') return null;
    return `new${newDraftScope ? `_${newDraftScope}` : newDraftKind ? `_${newDraftKind}` : ''}`;
  }
  // For an existing travel the id arrives asynchronously; until it resolves we
  // must not build a `..._null` key (it would orphan the draft under a wrong key).
  const id = normalizeTravelId(travelId);
  return travelId != null && /^\d+$/.test(travelId) && id != null && Number.isSafeInteger(id) && id > 0 ? travelId : null;
}

/**
 * Storage key of a wizard draft. The account is part of the key (#3212): on a
 * shared device another account neither sees nor overwrites this draft.
 */
export function buildTravelDraftKey(input: TravelDraftKeyInput): string | null {
  const suffix = draftKeySuffix(input);
  if (suffix == null || !input.ownerId) return null;
  // encodeURIComponent leaves underscores unchanged; they are the owner/suffix delimiter.
  try { return `${DRAFT_STORAGE_KEY}_u${encodeURIComponent(input.ownerId).replace(/_/g, '%5F')}_${suffix}`; }
  catch { return null; }
}

/** Pre-#3212 key without an owner: never shown, only expired after 24 hours. */
function buildLegacyDraftKey(input: TravelDraftKeyInput): string | null {
  const suffix = draftKeySuffix(input);
  return suffix == null ? null : `${DRAFT_STORAGE_KEY}_${suffix}`;
}

function dataTravelId(data: unknown): number | null {
  if (!data || typeof data !== 'object') return null;
  return normalizeTravelId((data as { id?: unknown }).id);
}

/** A snapshot of another article must not be written or compared under this key. */
function belongsToOtherTravel(data: unknown, isNew: boolean, travelId: string | null): boolean {
  if (isNew) return false;
  const id = dataTravelId(data);
  return id != null && id !== normalizeTravelId(travelId);
}

type DraftLifetime = { readonly key: string };

interface DraftRecoveryState {
  pendingBytes: string | null;
  recoveryFailed: boolean;
  retentionDays: DraftRetention;
  retentionFailed: boolean;
  pendingScope: DraftLifetime | null;
  hasPendingDraft: boolean;
  draftTimestamp: number | null;
  isRecovering: boolean;
  storageError: Error | null;
  storageErrorScope: object | null;
}

interface UseDraftRecoveryOptions {
  /** Account the draft belongs to; without it no draft is read or written (#3212). */
  ownerId: string | null;
  travelId: string | null;
  isNew: boolean;
  currentData?: TravelFormData | null;
  enabled?: boolean;
  /** Отдельный ключ черновика нового вида записи (#2666: заметка не подхватывает черновик полной статьи). */
  newDraftKind?: 'note';
  newDraftScope?: string;
}

interface UseDraftRecoveryReturn {
  activation: DraftLifetime | null;
  isCurrent: () => boolean;
  retentionDays: DraftRetention;
  changeRetention: (days: DraftRetention) => Promise<void>;
  retentionFailed: boolean;
  recoveryFailed: boolean;
  /** Whether a recoverable draft exists */
  hasPendingDraft: boolean;
  /** Timestamp of the pending draft */
  draftTimestamp: number | null;
  /** Recover the draft and return its data */
  recoverDraft: () => Promise<TravelFormData | null>;
  /** Dismiss the pending draft without recovering */
  dismissDraft: () => Promise<void>;
  /** Save current form data as draft */
  saveDraft: (data: TravelFormData) => void;
  /** Clear draft after successful save */
  clearDraft: () => Promise<void>;
  /** Loading state during recovery */
  isRecovering: boolean;
  /** Last local draft write failure; cleared only after a successful draft write. */
  storageError: Error | null;
  /** Persist the newest queued snapshot immediately. False means storage rejected the write. */
  flushDraft: () => Promise<boolean>;
}

/**
 * Hook for managing draft recovery with localStorage/AsyncStorage.
 * Automatically saves form data to storage and provides recovery options.
 */
export function useDraftRecovery(options: UseDraftRecoveryOptions): UseDraftRecoveryReturn {
  const { ownerId, travelId, isNew, currentData, enabled = true, newDraftKind, newDraftScope } = options;

  const [state, setState] = useState<DraftRecoveryState>({
    pendingBytes: null,
    recoveryFailed: false,
    retentionDays: 1,
    retentionFailed: false,
    pendingScope: null,
    hasPendingDraft: false,
    draftTimestamp: null,
    isRecovering: false,
    storageError: null,
    storageErrorScope: null,
  });

  const comparedDraftKeyRef = useRef<string | null>(null);
  const keyInput = { ownerId, travelId, isNew, newDraftKind, newDraftScope };
  const draftKey = buildTravelDraftKey(keyInput);
  const legacyDraftKey = buildLegacyDraftKey(keyInput);
  // The token is created by the render that owns these callbacks, but
  // only the committed effect may install it. A→B→A and disable/re-enable
  // create a distinct lifetime even though the persisted key stays stable.
  const scope = useMemo<DraftLifetime | null>(() => enabled && draftKey ? { key: draftKey } : null, [enabled, draftKey]);
  const lastEdit = useRef<{ lifetime: DraftLifetime; snapshot: string } | null>(null);
  const resumedEdit = useRef<TravelFormData | null>(null);
  const committedData = useRef(currentData);
  useCommittedLayoutEffect(() => { committedData.current = currentData; }, [currentData]);
  const retention = useRef<DraftRetention>(1);
  const activeRef = useRef<DraftLifetime | null>(null);
  const isCurrentActivation = useCallback(() => scope !== null && activeRef.current === scope, [scope]);
  const journalRef = useRef<ReturnType<typeof createDraftJournal> | null>(null);
  if (!journalRef.current) journalRef.current = createDraftJournal({
    storage: draftStorage,
    now: () => Date.now(),
    debounceMs: DRAFT_DEBOUNCE_MS,
    record: (_key, data, timestamp, retentionDays = 1) =>
      `{"data":${data},"timestamp":${timestamp},"retentionDays":${retentionDays}}`,
    onWrite: (_key, error, lifetime) => {
      if (error) console.warn('Failed to save draft:', error);
      if (lifetime && activeRef.current === lifetime) {
        setState(prev => !error && !prev.storageError ? prev : { ...prev, storageError: error, storageErrorScope: lifetime });
      }
    },
  });
  const journal = journalRef.current;

  // Commit the owner/key lifetime before passive scan and callers' effects.
  // Route changes are not proof that a server save acknowledged the old
  // draft: flush old edits, never implicitly delete them. The controller
  // already invokes explicit clearDraft on confirmed save or discard.
  useCommittedLayoutEffect(() => {
    activeRef.current = scope;
    comparedDraftKeyRef.current = null;
    resumedEdit.current = null;
    if (scope) {
      // The form survives a temporary verification barrier. In this case
      // currentData is the author's dirty copy, not a confirmed server baseline.
      const prior = lastEdit.current;
      const previous = prior?.lifetime.key === scope.key && committedData.current
        ? JSON.parse(prior.snapshot) as TravelFormData : null;
      if (previous && prior && areDraftsEquivalent(previous, committedData.current)) {
        comparedDraftKeyRef.current = scope.key;
        resumedEdit.current = previous;
        journal.resume(scope.key, prior.lifetime, scope);
        lastEdit.current = { ...prior, lifetime: scope };
      } else {
        lastEdit.current = null;
        retention.current = 1;
      }
    }
    const retentionDays = scope ? retention.current : 1;
    setState(prev => ({
      ...prev, pendingScope: null, pendingBytes: null, hasPendingDraft: false, draftTimestamp: null,
      isRecovering: false, recoveryFailed: false, retentionDays, retentionFailed: false,
      storageError: null, storageErrorScope: null,
    }));
    return () => {
      if (activeRef.current === scope) activeRef.current = null;
      if (scope) void journal.flush(scope.key);
    };
  }, [scope, journal]);

  // Initial storage scan for this committed key, not every form edit.
  useEffect(() => {
    if (!enabled || !draftKey || comparedDraftKeyRef.current === draftKey ||
        belongsToOtherTravel(currentData, isNew, travelId)) return;
    let cancelled = false;
    const isCurrent = () => !cancelled && scope !== null && activeRef.current === scope;
    const clearPending = () => {
      if (!isCurrent()) return;
      comparedDraftKeyRef.current = draftKey;
      setState(prev => ({ ...prev, pendingScope: null, pendingBytes: null, hasPendingDraft: false, draftTimestamp: null, isRecovering: false }));
    };
    const checkForDraft = async () => {
      try {
        if (legacyDraftKey) await journal.run(() => expireLegacyDraft(legacyDraftKey));
        if (!isCurrent()) return;
        const storedDraft = await journal.run(({ read }) => read(draftKey));
        if (!isCurrent()) return;
        if (!storedDraft) { clearPending(); return; }
        comparedDraftKeyRef.current = draftKey;
        const parsed = JSON.parse(storedDraft);
        if (!parsed || !parsed.data || !parsed.timestamp) return;
        const old = isDraftExpired(parsed.timestamp, parsed.retentionDays);
        const same = currentData && areDraftsEquivalent(stripUndefinedDeep(parsed.data), stripUndefinedDeep(currentData));
        if (old || same) {
          // A newer write may have arrived after the read. Remove only the
          // same bytes, inside the shared storage FIFO, in this same lifetime.
          await journal.run(async ({ read, remove }) => {
            if (!isCurrent() || await read(draftKey) !== storedDraft || !isCurrent()) return;
            await remove(draftKey);
          });
          clearPending();
          return;
        }
        if (belongsToOtherTravel(parsed.data, isNew, travelId)) { clearPending(); return; }
        retention.current = retentionOf(parsed.retentionDays);
        if (isCurrent()) setState(prev => ({
          ...prev, pendingBytes: storedDraft, retentionDays: retentionOf(parsed.retentionDays), pendingScope: scope, hasPendingDraft: true, draftTimestamp: parsed.timestamp, isRecovering: false,
        }));
      } catch (error) {
        if (isCurrent()) console.warn('Failed to check for draft:', error);
      }
    };
    void checkForDraft();
    return () => { cancelled = true; };
  }, [draftKey, legacyDraftKey, enabled, currentData, isNew, travelId, journal, scope]);

  const saveDraft = useCallback((data: TravelFormData) => {
    if (!scope || !draftKey || activeRef.current !== scope || belongsToOtherTravel(data, isNew, travelId)) return;
    try {
      const snapshot = JSON.stringify(stripUndefinedDeep(data));
      if (typeof snapshot !== 'string') throw new Error('Draft serialization failed');
      // Re-applying recovered fields can trigger the controller's dirty effect.
      // Keep the original edit date until the author actually changes content.
      const prior = resumedEdit.current;
      if (prior && areDraftsEquivalent(prior, data)) return;
      resumedEdit.current = null;
      lastEdit.current = { lifetime: scope, snapshot };
      journal.schedule(draftKey, snapshot, scope, { timestamp: Date.now(), retentionDays: retention.current });
    } catch (error) {
      // Keep failure as the newest edit so flush cannot acknowledge stale bytes.
      journal.scheduleFailure(draftKey, error instanceof Error ? error : new Error('Draft serialization failed'), scope);
    }
  }, [draftKey, scope, isNew, travelId, journal]);

  const changeRetention = useCallback(async (days: DraftRetention) => {
    if (!scope || !isCurrentActivation() || state.pendingScope === scope) return;
    const next = retentionOf(days);
    retention.current = next;
    setState(prev => ({ ...prev, retentionDays: next, retentionFailed: false }));
    const saved = await journal.changeRetention(scope.key, scope, next, isCurrentActivation);
    if (!saved && isCurrentActivation() && retention.current === next) {
      setState(prev => ({ ...prev, retentionFailed: true }));
    }
  }, [scope, isCurrentActivation, state.pendingScope, journal]);

  const flushDraft = useCallback((): Promise<boolean> => {
    if (!scope || !draftKey || activeRef.current !== scope) return Promise.resolve(true);
    return journal.flush(draftKey);
  }, [draftKey, scope, journal]);

  useEffect(() => {
    if (!enabled || Platform.OS !== 'web') return;
    const cleanupPageHide = addPageHideListener(() => { void flushDraft(); });
    const cleanupVisibilityChange = addVisibilityChangeListener(() => { void flushDraft(); });
    return () => {
      cleanupPageHide?.();
      cleanupVisibilityChange?.();
    };
  }, [enabled, flushDraft]);

  useEffect(() => {
    if (!enabled || Platform.OS === 'web') return;
    const subscription = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'background' || nextState === 'inactive') void flushDraft();
    });
    return () => subscription.remove();
  }, [enabled, flushDraft]);

  const resolvePending = useCallback(async (discard: boolean): Promise<TravelFormData | null> => {
    if (!scope || !isCurrentActivation() || state.pendingScope !== scope || !state.pendingBytes || state.isRecovering) return null;
    setState(prev => ({ ...prev, isRecovering: true, recoveryFailed: false }));
    try {
      const result = await journal.run(async ({ read, remove }) => {
        if (!isCurrentActivation()) return null;
        const bytes = await read(scope.key);
        if (!isCurrentActivation() || !bytes || bytes !== state.pendingBytes) return null;
        const parsed = JSON.parse(bytes);
        if (discard || isDraftExpired(parsed.timestamp, parsed.retentionDays)) {
          await remove(scope.key);
          return null;
        }
        journal.rememberRecovered(scope, bytes);
        lastEdit.current = { lifetime: scope, snapshot: JSON.stringify(parsed.data) };
        resumedEdit.current = JSON.parse(bytes).data;
        return parsed.data as TravelFormData;
      });
      if (!isCurrentActivation()) return null;
      setState(prev => ({
        ...prev, pendingScope: null, pendingBytes: null, hasPendingDraft: false,
        draftTimestamp: null, isRecovering: false, recoveryFailed: !discard && !result,
      }));
      return result;
    } catch {
      if (isCurrentActivation()) setState(prev => ({ ...prev, isRecovering: false, recoveryFailed: true }));
      return null;
    }
  }, [scope, isCurrentActivation, state.pendingScope, state.pendingBytes, state.isRecovering, journal]);
  const recoverDraft = useCallback(() => resolvePending(false), [resolvePending]);
  const dismissDraft = useCallback(async () => { await resolvePending(true); }, [resolvePending]);

  const clearDraft = useCallback(async () => {
    if (!scope || !draftKey || activeRef.current !== scope) return;
    try {
      lastEdit.current = null;
      resumedEdit.current = null;
      await journal.clear(draftKey, undefined, scope);
      if (activeRef.current !== scope) return;
      setState(prev => ({ ...prev, pendingScope: null, pendingBytes: null, hasPendingDraft: false, draftTimestamp: null, isRecovering: false }));
    } catch (error) {
      console.warn('Failed to clear draft:', error);
    }
  }, [draftKey, scope, journal]);

  // A leaving editor drains every remaining exact-key snapshot. Failed
  // writes stay pending for a later explicit retry; no stale UI callbacks.
  useEffect(() => () => { void journal.flushAll(); }, [journal]);

  return useMemo(() => ({
    activation: scope,
    isCurrent: isCurrentActivation,
    retentionDays: state.retentionDays,
    retentionFailed: state.retentionFailed,
    recoveryFailed: state.recoveryFailed,
    changeRetention,
    hasPendingDraft: scope !== null && state.pendingScope === scope && state.hasPendingDraft,
    draftTimestamp: scope !== null && state.pendingScope === scope ? state.draftTimestamp : null,
    recoverDraft,
    dismissDraft,
    saveDraft,
    flushDraft,
    clearDraft,
    isRecovering: scope !== null && state.pendingScope === scope && state.isRecovering,
    storageError: scope !== null && state.storageErrorScope === scope ? state.storageError : null,
  }), [scope, isCurrentActivation, changeRetention, state, recoverDraft, dismissDraft, saveDraft, flushDraft, clearDraft]);
}

async function expireLegacyDraft(key: string): Promise<void> {
  try {
    const stored = await getStorageItem(key);
    if (!stored) return;
    let timestamp: unknown;
    try {
      timestamp = (JSON.parse(stored) as { timestamp?: unknown } | null)?.timestamp;
    } catch {
      timestamp = undefined;
    }
    if (typeof timestamp !== 'number' || Date.now() - timestamp >= DRAFT_DAY_MS) {
      await removeStorageItem(key);
    }
  } catch {
    // A legacy record is never shown; failing to expire it must not block the editor.
  }
}

// Storage abstraction for cross-platform support
async function getStorageItem(key: string): Promise<string | null> {
  if (Platform.OS === 'web') {
    return localStorage.getItem(key);
  }
  return AsyncStorage.getItem(key);
}

async function setStorageItem(key: string, value: string): Promise<void> {
  if (Platform.OS === 'web') {
    localStorage.setItem(key, value);
    return;
  }
  return AsyncStorage.setItem(key, value);
}

async function removeStorageItem(key: string): Promise<void> {
  if (Platform.OS === 'web') {
    localStorage.removeItem(key);
    return;
  }
  return AsyncStorage.removeItem(key);
}

export default useDraftRecovery;
