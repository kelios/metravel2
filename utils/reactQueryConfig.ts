// src/utils/reactQueryConfig.ts
// ✅ Утилиты для оптимизации конфигурации React Query
// Оптимизировано для Expo 54 и React 19

import { QueryClient, DefaultOptions, type QueryFunction, type QueryKey } from '@tanstack/react-query';
import { Platform } from 'react-native';
import { isServerStillWorkingAfter } from '@/api/clientErrors';
import { setupQueryOnlineManager } from '@/utils/queryOnlineManager';
import { setupQueryFocusManager } from '@/utils/queryFocusManager';
import { readThroughAuthVerification } from '@/utils/authTransition';

interface QueryClientRuntimeOptions {
  enableStaticPrefetch?: boolean;
}

/** Обёртка одна на функцию: новая на каждый рендер заставляла бы наблюдателя слать лишние события. */
const verifiedReads = new WeakMap<object, unknown>();
const readAfterAuthVerification = <Data, Key extends QueryKey, PageParam>(queryFn: QueryFunction<Data, Key, PageParam>) => {
  let wrapped = verifiedReads.get(queryFn) as typeof queryFn | undefined;
  if (!wrapped) {
    // `signal` читается только после отмены барьером: само чтение включает отмену запроса при размонтировании.
    wrapped = (context) => readThroughAuthVerification(() => queryFn(context), () => context.signal.aborted);
    verifiedReads.set(queryFn, wrapped);
  }
  return wrapped;
};

let authAwareQueryClientClass: typeof QueryClient | undefined;
function getAuthAwareQueryClientClass(): typeof QueryClient {
  authAwareQueryClientClass ??= class AuthAwareQueryClient extends QueryClient {
    override defaultQueryOptions: QueryClient['defaultQueryOptions'] = (options) => {
      const alreadyDefaulted = (options as { _defaulted?: boolean })._defaulted;
      const defaulted = super.defaultQueryOptions(options);
      if (!alreadyDefaulted && typeof defaulted.queryFn === 'function') {
        defaulted.queryFn = readAfterAuthVerification(defaulted.queryFn);
      }
      return defaulted;
    };
  };
  return authAwareQueryClientClass;
}

// A request owns its entire cache. Finite GC timers keep that cache (and the
// rendered document captured by queries) alive long after the response ends.
// Enforce this after TanStack merges defaults: hooks can supply their own gcTime
// and already-defaulted options, so changing the client defaults alone is unsafe.
let serverQueryClientClass: typeof QueryClient | undefined;
function getServerQueryClientClass(): typeof QueryClient {
  serverQueryClientClass ??= class ServerQueryClient extends QueryClient {
    override defaultQueryOptions: QueryClient['defaultQueryOptions'] = (options) => ({
      ...super.defaultQueryOptions(options),
      gcTime: Infinity,
    });

    override defaultMutationOptions: QueryClient['defaultMutationOptions'] = (options) => ({
      ...super.defaultMutationOptions(options),
      gcTime: Infinity,
    });
  };
  return serverQueryClientClass;
}

/**
 * Оптимизированные настройки по умолчанию для React Query
 */
const defaultQueryOptions: DefaultOptions = {
  queries: {
    // Offline-first: cached data remains readable, while a first doomed request
    // is paused until the platform onlineManager reports connectivity.
    networkMode: 'online',

    // Время, в течение которого данные считаются свежими
    staleTime: 5 * 60 * 1000, // 5 минут
    
    // Время хранения данных в кеше после удаления из памяти
    gcTime: 10 * 60 * 1000, // 10 минут
    
    // Количество повторных попыток при ошибке
    retry: (failureCount, error: any) => {
      // Таймаут и 504: сервер ещё досчитывает брошенный запрос, повтор — второй
      // такой же расчёт рядом с первым. Опознаём по имени ошибки и статусу, а не
      // по тексту: текст таймаута локализован, и по нему правило работало только
      // в RU и EN — в BE/UK/PL таймаут повторялся дважды (#2184).
      if (isServerStillWorkingAfter(error)) return false

      const message = String(error?.message || '').toLowerCase()

      // Сетевые сбои тоже не повторяем: иначе мы искусственно растягиваем
      // "loading" и можем сильно ухудшить LCP.
      if (message.includes('failed to fetch') || message.includes('network request failed')) {
        return false
      }

      // Не повторяем для ошибок 4xx (клиентские ошибки)
      if (error?.status >= 400 && error?.status < 500) {
        return false;
      }
      // Повторяем до 2 раз для других ошибок
      return failureCount < 2;
    },
    
    // Задержка между повторными попытками (exponential backoff)
    retryDelay: (attemptIndex) => Math.min(1000 * 2 ** attemptIndex, 30000),
    
    // Web: не перезагружать при фокусе окна. Native: значение выставляет
    // `createOptimizedQueryClient` (LC-1) — там фокус приходит из `AppState`.
    refetchOnWindowFocus: false,

    // Перезагружать при восстановлении сети
    refetchOnReconnect: true,
    
    // Не перезагружать при монтировании, если данные свежие
    refetchOnMount: true,
  },
  mutations: {
    // Мутации по умолчанию НЕ повторяются: POST/PUT/DELETE без ключа
    // идемпотентности при таймауте или 5xx создавал бы дубликат (поездка,
    // сообщение, комментарий). Корневой клиент (`app/_layout.tsx`) всегда
    // переопределял это значение; теперь это дефолт для любого клиента.
    // Повтор включается точечно в конкретной мутации, если операция идемпотентна.
    retry: false,
  },
};

/**
 * Создает оптимизированный QueryClient
 */
export function createOptimizedQueryClient(
  customOptions?: Partial<DefaultOptions>,
  runtimeOptions?: QueryClientRuntimeOptions
): QueryClient {
  const isWebServer = Platform.OS === 'web' && typeof window === 'undefined';
  if (!isWebServer) {
    setupQueryOnlineManager();
    setupQueryFocusManager();
  }

  const Client = isWebServer ? getServerQueryClientClass() : getAuthAwareQueryClientClass();
  const client = new Client({
    defaultOptions: {
      ...defaultQueryOptions,
      queries: {
        ...defaultQueryOptions.queries,
        // LC-1: на Android/iOS возврат приложения на передний план (`AppState`
        // → `focusManager`) перезапрашивает устаревшие запросы; на web
        // поведение прежнее — без refetch по фокусу вкладки.
        refetchOnWindowFocus: Platform.OS !== 'web',
      },
      ...customOptions,
    },
  });

  if (isWebServer) {
    client.setDefaultOptions({
      ...client.getDefaultOptions(),
      queries: { ...client.getDefaultOptions().queries, gcTime: Infinity },
      mutations: { ...client.getDefaultOptions().mutations, gcTime: Infinity },
    });
  }

  // ✅ НОВОЕ: Настройка для React 19 - автоматический batching
  // React 19 автоматически батчит обновления, но мы можем оптимизировать дальше
  if (Platform.OS === 'web' && typeof window !== 'undefined' && runtimeOptions?.enableStaticPrefetch !== false) {
    // P5.1: Prefetch статических данных (фильтры, страны) при idle
    if ('requestIdleCallback' in window) {
      (window as any).requestIdleCallback(() => {
        // Reuse the dictionary's existing dynamic entry instead of loading
        // another wrapper chunk on the very same idle action.
        Promise.resolve(import('@/utils/pointCategoryDictionaryQuery'))
          .then((dictionary) => {
            prefetchStaticPointCategories(client, dictionary);
          })
          .catch(() => {
          // Не блокируем приложение при ошибке prefetch
          });
      }, { timeout: 5000 });
    }
  }

  return client;
}

/** Same locale-bound normalized dictionary and TTL as its screen consumer. */
export function prefetchStaticPointCategories(
  client: QueryClient,
  dictionary: Pick<typeof import('@/utils/pointCategoryDictionaryQuery'),
    'pointCategoryDictionaryQueryKey' | 'fetchPointCategoryDictionary'>,
) {
  const queryKey = dictionary.pointCategoryDictionaryQueryKey();
  // Capture the locale once, from the exact key, before a queued React Query
  // fetch or language switch. No eager dictionary/i18n import is needed.
  return client.prefetchQuery({
    queryKey,
    queryFn: () => dictionary.fetchPointCategoryDictionary(queryKey[1]),
    staleTime: queryConfigs.static.staleTime,
  });
}

/**
 * Настройки для разных типов запросов
 */
export const queryConfigs = {
  // Для часто изменяющихся данных (списки, поиск)
  dynamic: {
    staleTime: 1 * 60 * 1000, // 1 минута
    gcTime: 5 * 60 * 1000, // 5 минут
    refetchOnMount: true,
  },
  
  // Для редко изменяющихся данных (профили, настройки)
  static: {
    staleTime: 30 * 60 * 1000, // 30 минут
    gcTime: 60 * 60 * 1000, // 1 час
    refetchOnMount: false,
  },
  
  // Для критических данных (аутентификация)
  critical: {
    staleTime: 0, // Всегда проверять
    gcTime: 5 * 60 * 1000, // 5 минут
    refetchOnMount: true,
    refetchOnWindowFocus: true,
  },
  
  // Для больших списков (пагинация)
  paginated: {
    staleTime: 5 * 60 * 1000, // 5 минут
    gcTime: 10 * 60 * 1000, // 10 минут
    refetchOnMount: false,
  },

  // Включать точечно и только после измерений:
  // может приводить к лишним запросам в StrictMode/повторных рендерах.
  prefetchInRender: {
    experimental_prefetchInRender: true,
  },
};
