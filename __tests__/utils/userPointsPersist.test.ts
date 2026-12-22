/**
 * #3130/#3161 — коллекция пинов «Моих точек» персистится отдельным ключом storage:
 * запись только на события самой коллекции, потолок размера; серверный поиск и
 * общий снимок `metravel-rq-cache` её не содержат.
 */
import { dehydrate, hashKey, QueryClient } from '@tanstack/react-query';

jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  USER_POINTS_PERSIST_MAX_POINTS,
  USER_POINTS_PERSIST_STORAGE_KEY,
  shouldPersistUserPointsQuery,
  userPointsPersistence,
} from '@/utils/userPointsPersist';

const points = (n: number) => Array.from({ length: n }, (_, i) => ({ id: i + 1 }));
const readSnapshotKeys = async () => {
  const raw = await AsyncStorage.getItem(USER_POINTS_PERSIST_STORAGE_KEY);
  if (!raw) return null;
  return (JSON.parse(raw).clientState?.queries || []).map((q: any) => q.queryKey);
};

describe('shouldPersistUserPointsQuery', () => {
  const query = (key: unknown[], data: unknown, status = 'success') => {
    const source = new QueryClient();
    source.setQueryData(key, data);
    const stored = dehydrate(source).queries[0];
    source.clear();
    return { ...stored, state: { ...stored.state, status } };
  };

  it('персистит коллекцию пинов, пока она в потолке', () => {
    expect(shouldPersistUserPointsQuery(query(['userPointsAll', '1'], points(10)))).toBe(true);
    expect(shouldPersistUserPointsQuery(query(['userPointsAll', '1'], points(USER_POINTS_PERSIST_MAX_POINTS)))).toBe(true);
  });

  it('НЕ персистит чужие домены, серверный поиск, не-success и коллекцию выше потолка', () => {
    expect(shouldPersistUserPointsQuery(query(['favorites', '1'], []))).toBe(false);
    expect(shouldPersistUserPointsQuery(query(['userPointsSearch', '1', 'озеро'], points(1)))).toBe(false);
    expect(shouldPersistUserPointsQuery(query(['userPointsAll', '1', 'pagination'], { complete: true }))).toBe(false);
    expect(shouldPersistUserPointsQuery(query(['userPointsAll', '1'], points(1), 'pending'))).toBe(false);
    expect(shouldPersistUserPointsQuery(query(['userPointsAll', '2'], points(USER_POINTS_PERSIST_MAX_POINTS + 1)))).toBe(false);
  });
});

describe('#5200 secondary persistence trust boundary', () => {
  beforeEach(async () => {
    jest.useFakeTimers();
    await AsyncStorage.clear();
  });
  afterEach(() => { jest.useRealTimers(); });

  const snapshot = (queries: unknown[], mutations: unknown[] = []) => ({
    buster: 'v2', timestamp: Date.now(), clientState: { queries, mutations },
  });
  const persistedQuery = (key: unknown[], data: unknown, status = 'success') => {
    const source = new QueryClient();
    source.setQueryData(key, data);
    const query = dehydrate(source).queries[0];
    source.clear();
    return { ...query, state: { ...query.state, status } };
  };
  const writeSnapshot = async (value: unknown) =>
    AsyncStorage.setItem(USER_POINTS_PERSIST_STORAGE_KEY, JSON.stringify(value));

  it('only hydrates legitimate collection keys, hashes, success and bounded arrays', async () => {
    const good = persistedQuery(['userPointsAll', '42'], points(3));
    const validKeyWrongHash = {
      ...persistedQuery(['userPointsAll', '43'], points(1)),
      queryHash: hashKey(['favorites', '43']),
    };
    const queries = [
      good,
      persistedQuery(['favorites', '42'], [{ id: 700 }]),
      persistedQuery(['userPointsSearch', '42', 'synthetic'], points(1)),
      persistedQuery(['userPointsAll', '42', 'pagination'], points(1)),
      persistedQuery(['userPointsAll', ''], points(1)),
      persistedQuery(['userPointsAll', null], points(1)),
      persistedQuery(['userPointsAll', 42], points(1)),
      persistedQuery(['userPointsAll', { owner: '42' }], points(1)),
      persistedQuery(['userPointsAll', '44'], points(USER_POINTS_PERSIST_MAX_POINTS + 1)),
      persistedQuery(['userPointsAll', '45'], points(1), 'pending'),
      persistedQuery(['userPointsAll', '46'], points(1), 'error'),
      persistedQuery(['userPointsAll', '47'], { points: points(1) }),
      validKeyWrongHash,
    ];
    await writeSnapshot(snapshot(queries));
    const fresh = new QueryClient();
    await userPointsPersistence.restore(fresh);
    expect(fresh.getQueryCache().getAll().map(q => q.queryKey)).toEqual([['userPointsAll', '42']]);
    expect(fresh.getQueryData(['userPointsAll', '42'])).toEqual(points(3));
    expect(fresh.getQueryData(['favorites', '43'])).toBeUndefined();
  });

  it('writes only the same owned, canonical and successful bounded collection set', async () => {
    const client = new QueryClient();
    const unsubscribe = userPointsPersistence.subscribe(client);
    const valid = ['userPointsAll', '42'];
    try {
      client.setQueryData(valid, points(1));
      client.setQueryData(['userPointsAll', null], points(1));
      client.setQueryData(['userPointsAll', 42], points(1));
      client.setQueryData(['userPointsAll', ''], points(1));
      client.setQueryData(['userPointsAll', { owner: '42' }], points(1));
      client.setQueryData(['userPointsAll', '43'], points(USER_POINTS_PERSIST_MAX_POINTS + 1));
      client.setQueryData(['userPointsAll', '44'], { malformed: true });
      client.setQueryData(['userPointsAll', '45', 'pagination'], points(1));
      client.setQueryData(['favorites', '42'], points(1));
      const forged = persistedQuery(['userPointsAll', '46'], points(1));
      client.getQueryCache().build(client, {
        queryKey: forged.queryKey, queryHash: hashKey(['favorites', '46']),
      }, forged.state);
      const error = client.getQueryCache().build(client, { queryKey: ['userPointsAll', '47'] });
      error.setState({ status: 'error', data: points(1) });
      const pending = client.getQueryCache().build(client, { queryKey: ['userPointsAll', '48'] });
      pending.setState({ status: 'pending', data: points(1) });
      await jest.advanceTimersByTimeAsync(0);
      expect(await readSnapshotKeys()).toEqual([valid]);
      const fresh = new QueryClient();
      await userPointsPersistence.restore(fresh);
      expect(fresh.getQueryCache().getAll().map(q => q.queryKey)).toEqual([valid]);
      expect(fresh.getQueryData(valid)).toEqual(points(1));
    } finally { unsubscribe(); }
  });

  it('does not hydrate or persist a paused unrelated mutation', async () => {
    const mutationState = {
      context: undefined, data: undefined, error: null, failureCount: 0,
      failureReason: null, isPaused: true, status: 'pending' as const,
      variables: { private: 'synthetic draft' }, submittedAt: Date.now(),
    };
    const key = ['userPointsAll', '42'];
    await writeSnapshot(snapshot([persistedQuery(key, points(1))], [
      { mutationKey: ['unrelated-profile-write'], state: mutationState },
    ]));
    const fresh = new QueryClient();
    await userPointsPersistence.restore(fresh);
    expect(fresh.getMutationCache().getAll()).toHaveLength(0);
    expect(fresh.getQueryData(key)).toEqual(points(1));

    fresh.getMutationCache().build(fresh, {
      mutationKey: ['unrelated-profile-write'], mutationFn: async () => null,
    }, mutationState);
    const unsubscribe = userPointsPersistence.subscribe(fresh);
    try {
      fresh.setQueryData(key, points(2));
      await jest.advanceTimersByTimeAsync(0);
      const raw = await AsyncStorage.getItem(USER_POINTS_PERSIST_STORAGE_KEY);
      const saved = JSON.parse(raw!);
      expect(saved.clientState.mutations).toEqual([]);
      expect(saved.clientState.queries.map((q: { queryKey: unknown[] }) => q.queryKey)).toEqual([key]);
      expect(raw).not.toContain('synthetic draft');
    } finally { unsubscribe(); }
  });

  it('drops malformed entries without losing the legitimate sibling', async () => {
    const valid = persistedQuery(['userPointsAll', '42'], points(2));
    await writeSnapshot(snapshot([
      null,
      {},
      { queryKey: ['userPointsAll', '43'], queryHash: hashKey(['userPointsAll', '43']), state: null },
      { ...persistedQuery(['userPointsAll', '44'], points(1)), state: { status: 'success', data: points(1) } },
      { ...persistedQuery(['userPointsAll', '45'], points(1)), promise: {} },
      { ...persistedQuery(['userPointsAll', '46'], points(1)), queryType: 'infinite' },
      { ...persistedQuery(['userPointsAll', '47'], points(1)), queryHash: {} },
      valid,
    ]));
    const fresh = new QueryClient();
    await expect(userPointsPersistence.restore(fresh)).resolves.toBeUndefined();
    expect(fresh.getQueryCache().getAll().map(q => q.queryKey)).toEqual([['userPointsAll', '42']]);
    expect(fresh.getQueryData(['userPointsAll', '42'])).toEqual(points(2));
  });

  it('keeps valid v2 data timestamps and invalidation while TanStack resets fetch status', async () => {
    const key = ['userPointsAll', '42'];
    const valid = persistedQuery(key, points(2));
    await writeSnapshot(snapshot([{
      ...valid,
      state: { ...valid.state, fetchStatus: 'fetching', isInvalidated: true },
    }]));
    const fresh = new QueryClient();
    await userPointsPersistence.restore(fresh);
    expect(fresh.getQueryState(key)).toMatchObject({
      data: points(2), status: 'success', fetchStatus: 'idle',
      dataUpdatedAt: valid.state.dataUpdatedAt, isInvalidated: true,
    });
  });

  it.each([
    { timestamp: Date.now() - 8 * 24 * 60 * 60 * 1000 },
    { buster: 'v1' },
  ])('leaves expiry and buster rejection with TanStack', async (override) => {
    await writeSnapshot({ ...snapshot([persistedQuery(['userPointsAll', '42'], points(1))]), ...override });
    const fresh = new QueryClient();
    await userPointsPersistence.restore(fresh);
    expect(fresh.getQueryCache().getAll()).toEqual([]);
    expect(await AsyncStorage.getItem(USER_POINTS_PERSIST_STORAGE_KEY)).toBeNull();
  });

  it.each([
    'not-json',
    'null',
    JSON.stringify({ timestamp: 'invalid', buster: 'v2', clientState: { queries: [], mutations: [] } }),
    JSON.stringify({ timestamp: Date.now(), buster: 'v2', clientState: { queries: {} } }),
  ])('discards malformed snapshot roots without throwing or hydrating', async (raw) => {
    await AsyncStorage.setItem(USER_POINTS_PERSIST_STORAGE_KEY, raw);
    const fresh = new QueryClient();
    await userPointsPersistence.restore(fresh);
    expect(fresh.getQueryCache().getAll()).toEqual([]);
    expect(fresh.getMutationCache().getAll()).toEqual([]);
    expect(await AsyncStorage.getItem(USER_POINTS_PERSIST_STORAGE_KEY)).toBeNull();
  });
});

describe('userPointsPersistence (свой ключ, запись на свои события)', () => {
  beforeEach(async () => {
    jest.useFakeTimers();
    await AsyncStorage.clear();
  });
  afterEach(() => { jest.useRealTimers(); });

  it('сразу восстанавливает подтверждённые правки и не возвращает старый снимок позже (#4249)', async () => {
    const key = ['userPointsAll', '1'];
    const client = new QueryClient();
    const unsubscribe = userPointsPersistence.subscribe(client);
    const readFresh = async () => {
      const fresh = new QueryClient();
      await userPointsPersistence.restore(fresh);
      return fresh.getQueryData(key);
    };
    try {
      await client.fetchQuery({ queryKey: key, queryFn: async () => [] });
      await jest.advanceTimersByTimeAsync(0);
      expect(await readFresh()).toEqual([]);

      for (const pins of [[{ id: 1, color: 'blue' }], [{ id: 1, color: 'red' }], []]) {
        client.setQueryData(key, pins);
        await jest.advanceTimersByTimeAsync(0);
        expect(await readFresh()).toEqual(pins);
      }

      client.setQueryData(key, points(1));
      client.removeQueries({ queryKey: key });
      await jest.advanceTimersByTimeAsync(1);
      expect(await readFresh()).toBeUndefined();
      await jest.advanceTimersByTimeAsync(1500);
      expect(await readFresh()).toBeUndefined();
    } finally {
      unsubscribe();
    }
  });

  it('не заменяет снимок при старте запроса, пишет только готовые пины', async () => {
    const client = new QueryClient();
    const unsubscribe = userPointsPersistence.subscribe(client);
    const key = ['userPointsAll', '1'];
    let resolve!: (value: { id: number }[]) => void;
    const pending = new Promise<{ id: number }[]>(done => { resolve = done; });
    try {
      const request = client.fetchQuery({ queryKey: key, queryFn: () => pending });
      await jest.advanceTimersByTimeAsync(0);
      expect(await readSnapshotKeys()).toBeNull();
      resolve(points(1));
      await request;
      await jest.advanceTimersByTimeAsync(0);
      expect(await readSnapshotKeys()).toEqual([key]);
    } finally {
      unsubscribe();
    }
  });

  it('пишет коллекцию и отметку своим ключом и восстанавливает их', async () => {
    const client = new QueryClient();
    await userPointsPersistence.restore(client);
    const unsubscribe = userPointsPersistence.subscribe(client);

    client.setQueryData(['userPointsAll', '1'], points(3));
    client.setQueryData(['userPointsSearch', '1', 'озеро'], points(1));
    client.setQueryData(['favorites', '1'], [{ id: 7 }]);
    await jest.advanceTimersByTimeAsync(0);

    const keys = await readSnapshotKeys();
    expect(keys).toContainEqual(['userPointsAll', '1']);
    expect(keys).not.toContainEqual(['userPointsSearch', '1', 'озеро']);
    expect(keys).not.toContainEqual(['favorites', '1']);
    expect(await AsyncStorage.getItem('metravel-rq-cache')).toBeNull();
    unsubscribe();

    const fresh = new QueryClient();
    await userPointsPersistence.restore(fresh);
    expect(fresh.getQueryData(['userPointsAll', '1'])).toEqual(points(3));
  });

  it('не пишет на события чужих запросов и очищает снимок при удалении коллекции (смена владельца)', async () => {
    const client = new QueryClient();
    client.setQueryData(['userPointsAll', '1'], points(2));
    const unsubscribe = userPointsPersistence.subscribe(client);
    const setItem = jest.spyOn(AsyncStorage, 'setItem');

    client.setQueryData(['favorites', '1'], [{ id: 1 }]);
    client.setQueryData(['travels'], [{ id: 2 }]);
    await jest.advanceTimersByTimeAsync(0);
    expect(setItem).not.toHaveBeenCalled();

    client.removeQueries({ queryKey: ['userPointsAll'] });
    await jest.advanceTimersByTimeAsync(0);
    expect(setItem).toHaveBeenCalled();
    expect(await readSnapshotKeys()).toEqual([]);
    setItem.mockRestore();
    unsubscribe();
  });
});
