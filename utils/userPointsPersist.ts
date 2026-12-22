// utils/userPointsPersist.ts
// #3130/#3161 — персист коллекции «Моих точек» (`userPointsAll`, лёгкие пины)
// ОТДЕЛЬНЫМ ключом storage, а не в общем снимке `metravel-rq-cache`.
//
// Почему не общий whitelist (`utils/queryPersist.ts`): общий персистер
// пересохраняет весь снимок на любое событие любого запроса (раз в секунду),
// а коллекция владельца — ~290 КБ пинов (2656 × ~110 байт). В общем снимке это
// синхронный `localStorage.setItem` на каждый чих кэша и риск упереться в
// лимит строки (Android AsyncStorage ~2 МБ на запись, web ~5 МБ) — тогда молча
// пропал бы офлайн-слой favorites/history/travel-status (#994).
// Здесь: свой ключ, запись только на события самой коллекции, потолок размера.

import {
  persistQueryClientRestore,
  persistQueryClientSave,
  type PersistedClient,
} from '@tanstack/react-query-persist-client';
import { createAsyncStoragePersister } from '@tanstack/query-async-storage-persister';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { hashKey, type QueryClient, type QueryKey } from '@tanstack/react-query';

export const USER_POINTS_PERSIST_STORAGE_KEY = 'metravel-rq-userpoints';
// v2 (#3161): коллекция — пины, а не полные карточки; старый снимок отбрасывается.
const USER_POINTS_PERSIST_BUSTER = 'v2';
// Как у общего персиста: переживает перезапуск, но не вечный.
const USER_POINTS_PERSIST_MAX_AGE = 1000 * 60 * 60 * 24 * 7;
/**
 * Потолок коллекции для персиста: выше — экран качает заново (один запрос
 * пинов), зато запись не упирается в лимит строки хранилища
 * (10 000 × ~110 байт ≈ 1,1 МБ).
 */
export const USER_POINTS_PERSIST_MAX_POINTS = 10000;

const COLLECTION_ROOT = 'userPointsAll';

type StoredQuery = PersistedClient['clientState']['queries'][number];

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const isNonNegative = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0;

/**
 * Запрос относится к коллекции «Моих точек»: ровно `['userPointsAll', owner]`.
 * Серверный поиск (`userPointsSearch`) — другой корень и не персистится.
 * Сохраняем прежний охват событий удаления, включая гостевой placeholder.
 */
export const isUserPointsPersistKey = (queryKey: QueryKey): boolean =>
  Array.isArray(queryKey) && queryKey.length === 2 && queryKey[0] === COLLECTION_ROOT;

/** One boundary for live and serialized ordinary owner collections. */
export const shouldPersistUserPointsQuery = (query: unknown): query is StoredQuery => {
  if (!isRecord(query) || !isRecord(query.state)) return false;
  const { queryKey, queryHash, queryType, state } = query;
  if (!Array.isArray(queryKey) || !isUserPointsPersistKey(queryKey)) return false;
  // Null is a guest placeholder, never a private collection owner.
  if (typeof queryKey[1] !== 'string' || !queryKey[1].trim()) return false;
  // Hydrate addresses an existing query by its hash, not its queryKey.
  if (queryHash !== hashKey(queryKey) || queryType !== undefined) return false;
  return state.status === 'success'
    && Array.isArray(state.data)
    && state.data.length <= USER_POINTS_PERSIST_MAX_POINTS
    && state.error === null
    && typeof state.isInvalidated === 'boolean'
    && (state.fetchStatus === 'idle' || state.fetchStatus === 'fetching' || state.fetchStatus === 'paused')
    && ['dataUpdateCount', 'dataUpdatedAt', 'errorUpdateCount', 'errorUpdatedAt', 'fetchFailureCount']
      .every((field) => isNonNegative(state[field]))
    && 'fetchFailureReason' in state
    && (state.fetchMeta === null || isRecord(state.fetchMeta))
    && (query.meta === undefined || isRecord(query.meta))
    && (query.dehydratedAt === undefined || isNonNegative(query.dehydratedAt));
};

// A zero timestamp tells TanStack restore to discard a malformed root via its
// existing removeClient path instead of trying to hydrate invalid data.
const emptySnapshot = (): PersistedClient => ({
  timestamp: 0, buster: '', clientState: { mutations: [], queries: [] },
});

/** Secondary storage contains collections only, never paused write operations. */
function filterSnapshot(value: unknown): PersistedClient {
  if (!isRecord(value) || !isNonNegative(value.timestamp) || typeof value.buster !== 'string'
    || !isRecord(value.clientState) || !Array.isArray(value.clientState.queries)) return emptySnapshot();
  return {
    timestamp: value.timestamp,
    buster: value.buster,
    clientState: {
      mutations: [],
      // A successful collection has no dehydrated promise; never hydrate a
      // serialized promise/thenable even if a corrupted entry claims success.
      queries: value.clientState.queries.filter(
        (query): query is StoredQuery => shouldPersistUserPointsQuery(query) && query.promise === undefined,
      ),
    },
  };
}

const persister = createAsyncStoragePersister({
  storage: AsyncStorage,
  key: USER_POINTS_PERSIST_STORAGE_KEY,
  // #4249: после подтверждения правки F5 должен восстановить уже новый список.
  // Один персистер упорядочивает записи, включая удаление при смене владельца.
  throttleTime: 0,
  serialize: (saved) => JSON.stringify(filterSnapshot(saved)),
  deserialize: (raw) => {
    try {
      return filterSnapshot(JSON.parse(raw));
    } catch {
      return emptySnapshot();
    }
  },
});

const optionsFor = (queryClient: QueryClient) => ({
  queryClient,
  persister,
  maxAge: USER_POINTS_PERSIST_MAX_AGE,
  buster: USER_POINTS_PERSIST_BUSTER,
  dehydrateOptions: {
    shouldDehydrateQuery: shouldPersistUserPointsQuery,
    shouldDehydrateMutation: () => false,
  },
});

/** Дополнительный персист для провайдера: restore до монтирования, subscribe после. */
export type SecondaryQueryPersistence = {
  restore: (queryClient: QueryClient) => Promise<void>;
  subscribe: (queryClient: QueryClient) => () => void;
};

export const userPointsPersistence: SecondaryQueryPersistence = {
  restore: (queryClient) => persistQueryClientRestore(optionsFor(queryClient)),
  /**
   * Пишем только на события коллекции (в том числе `removed` при смене
   * владельца — снимок очищается), а не на каждое обновление любого запроса.
   */
  subscribe: (queryClient) => {
    const options = optionsFor(queryClient);
    return queryClient.getQueryCache().subscribe((event) => {
      if (!isUserPointsPersistKey(event.query.queryKey)) return;
      // Не сериализуем до 10 000 пинов на старт запроса, повторы и события наблюдателей.
      // success покрывает и ответ сервера, и setQueryData после записи точки.
      if (event.type === 'updated') {
        if (!['success', 'invalidate', 'error', 'setState'].includes(event.action.type)) return;
      } else if (event.type !== 'removed' && !(event.type === 'added' && event.query.state.status === 'success')) {
        return;
      }
      void persistQueryClientSave(options);
    });
  },
};
