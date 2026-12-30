/**
 * #1015 — настройки PersistQueryClientProvider на настоящем persister (mock
 * AsyncStorage): и в записанном, и в восстановленном снапшоте остаётся ТОЛЬКО
 * whitelist-домен (favorites). Проверяет не предикат, а фактическую дегидрацию.
 */
import { dehydrate, QueryClient } from '@tanstack/react-query';
import { persistQueryClient } from '@tanstack/react-query-persist-client';

// Штатный in-memory jest-мок AsyncStorage — фиксируем что реально пишет persister.
jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

import AsyncStorage from '@react-native-async-storage/async-storage';
import { queryPersistenceOptions } from '@/utils/queryPersist';

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe('queryPersistenceOptions snapshot (#1015)', () => {
  beforeEach(() => AsyncStorage.clear());

  it('rejects a stale quest-bundle at restore without dropping favorites', async () => {
    const old = new QueryClient();
    old.setQueryData(['favorites', '42'], [{ id: 1 }]);
    old.setQueryData(['quest-bundle', 'minsk', 'ru'], { steps: [{ answer_pattern: 'private-key' }] });
    await AsyncStorage.setItem('metravel-rq-cache', JSON.stringify({
      buster: 'v1', timestamp: Date.now(), clientState: dehydrate(old),
    }));
    const saved = await queryPersistenceOptions.persister.restoreClient();
    expect(saved?.clientState.queries.map(({ queryKey }) => queryKey)).toEqual([['favorites', '42']]);
    expect(JSON.stringify(saved)).not.toContain('private-key');
    old.clear();
  });

  it('персистит favorites, но НЕ travels в реальном снапшоте', async () => {
    const client = new QueryClient();
    const [unsubscribe, restored] = persistQueryClient({ queryClient: client, ...queryPersistenceOptions });
    // Подписка на запись появляется только после restore.
    await restored;

    client.setQueryData(['favorites', '42'], [{ id: 1 }]);
    client.setQueryData(['travels'], [{ id: 999 }]);
    // throttleTime=1000 у persister → ждём реального flush записи в storage.
    await wait(1300);

    const raw = await AsyncStorage.getItem('metravel-rq-cache');
    expect(raw).toBeTruthy();
    const snapshot = JSON.parse(raw as string) as { buster: string; clientState: { queries: { queryKey: unknown }[] } };
    expect(snapshot.clientState.queries.map(({ queryKey }) => queryKey)).toEqual([['favorites', '42']]);
    expect(snapshot.buster).toBe('v1');

    unsubscribe();
    client.clear();
  });
});
