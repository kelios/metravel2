// utils/queryPersist.ts
// FE-INFRA #1015 — prerequisite for #994 (миграция favorites/history/
// recommendations/travelStatus на чистый React Query без регресса offline).
//
// Подключает persistQueryClient поверх смонтированного QueryClient с УЗКИМ
// whitelist по domain-ключам. Цель — заменить ручной AsyncStorage-мирор внутри
// сторов (loadServerCached/SERVER_*_CACHE_KEY) единым persist-слоем RQ.
//
// Почему узкий whitelist, а не весь кэш:
//  - auth/user-profile — session-critical, staleTime 0, гидрируется в boot
//    authStore.checkAuthentication (getActiveQueryClient().fetchQuery) — НЕ
//    персистим, чтобы persist-restore не гонялся с boot-порядком и не подсовывал
//    протухший профиль;
//  - map/travels/quests — объёмные/волатильные (или у quest-bundle уже свой
//    офлайн-персист) — не раздуваем storage и не рискуем staleness на карте;
//  - gamification — session-scoped, дешевле перезапросить.
// Персистим ровно офлайн-домены серверного стейта из #994.

import { Platform } from 'react-native';
import {
  persistQueryClient,
  type PersistQueryClientOptions,
  type PersistedClient,
} from '@tanstack/react-query-persist-client';
import { createAsyncStoragePersister } from '@tanstack/query-async-storage-persister';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { QueryClient, Query } from '@tanstack/react-query';

// Ключ и buster: bump buster при смене формы данных/whitelist — старый
// персист-снимок будет отброшен на restore, а не гидрирован в новую схему.
const PERSIST_STORAGE_KEY = 'metravel-rq-cache';
const PERSIST_BUSTER = 'v1';

// 7 дней — офлайн-домены должны переживать перезапуск, но не быть вечными.
const PERSIST_MAX_AGE = 1000 * 60 * 60 * 24 * 7;

// Троттлинг записи в AsyncStorage, чтобы не бить хранилище на каждый апдейт кэша.
const PERSIST_THROTTLE = 1000;

// Top-level query-key префиксы офлайн-доменов #994 (см. api/queryKeys.ts:
// favorites/recommendations/viewHistory/travelStatus). Ключи scoped по userId,
// но корневой сегмент общий — фильтруем по нему.
const PERSISTED_KEY_PREFIXES = new Set<string>([
  'favorites',
  'recommendations',
  'view-history',
  'travel-status',
  // Коллекция «Моих точек» (`userPointsAll`, ~1,2 МБ у владельца) НЕ здесь:
  // у неё свой ключ и запись только на свои события — `utils/userPointsPersist.ts` (#3130).
]);

type StoredQuery = PersistedClient['clientState']['queries'][number];

/** Restore and persist only successful queries from the same allowlist. */
export const shouldPersistQuery = (query: Query | StoredQuery): boolean =>
  // The web guest list has its own durable key. Never rehydrate a consumed snapshot.
  !(Platform.OS === 'web' && Array.isArray(query.queryKey) && query.queryKey[0] === 'favorites' && query.queryKey[1] === null) &&
  query.state.status === 'success' && PERSISTED_KEY_PREFIXES.has(
    Array.isArray(query.queryKey) ? query.queryKey[0] : query.queryKey,
  );

const persister = createAsyncStoragePersister({
  storage: AsyncStorage,
  key: PERSIST_STORAGE_KEY,
  throttleTime: PERSIST_THROTTLE,
  // Enforce the same boundary on restore. In particular a stale quest-bundle
  // with answer keys must never be hydrated ahead of the offline catalog.
  deserialize: (raw) => {
    const saved = JSON.parse(raw) as PersistedClient;
    saved.clientState.queries = saved.clientState.queries.filter(shouldPersistQuery);
    return saved;
  },
});

/**
 * Общие options для PersistQueryClientProvider и legacy imperative wiring.
 * Provider выставляет restoring-контекст до монтирования запросов, поэтому
 * cold start не успевает затереть восстановленные данные сетевой ошибкой.
 */
export const queryPersistenceOptions: Omit<PersistQueryClientOptions, 'queryClient'> = {
  persister,
  maxAge: PERSIST_MAX_AGE,
  buster: PERSIST_BUSTER,
  dehydrateOptions: {
    shouldDehydrateQuery: shouldPersistQuery,
  },
};

// Идемпотентность: один смонтированный QueryClient на жизнь приложения, но
// AppProviders может ре-рендериться и React StrictMode дважды вызывает эффекты.
// WeakSet не даёт повторно подписать один и тот же клиент (двойная подписка =
// двойная запись в storage), но разрешает подключить действительно новый клиент.
const wiredClients = new WeakSet<QueryClient>();

/**
 * Подключает persistQueryClient к переданному QueryClient. Безопасно вызывать
 * многократно — повторные вызовы для того же клиента игнорируются.
 * Legacy imperative API оставлен для узких интеграционных тестов; приложение
 * использует PersistQueryClientProvider, который координирует restore с boot.
 */
export function setupQueryPersistence(queryClient: QueryClient): void {
  if (wiredClients.has(queryClient)) return;
  wiredClients.add(queryClient);

  persistQueryClient({
    queryClient,
    ...queryPersistenceOptions,
  });
}
