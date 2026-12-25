import { createDraftJournal } from '@/utils/draftJournal';

function fixture() {
  const values = new Map<string, string>();
  let now = 123;
  const storage = {
    read: jest.fn(async (key: string) => values.get(key) ?? null),
    write: jest.fn(async (key: string, value: string) => { values.set(key, value); }),
    remove: jest.fn(async (key: string) => { values.delete(key); }),
  };
  const onWrite = jest.fn();
  const newJournal = () => createDraftJournal({
    storage, now: () => now, debounceMs: 2000, record: (_key, data, timestamp) => JSON.stringify({ data: JSON.parse(data), timestamp }), onWrite,
  });
  const journal = newJournal();
  const heldWrite = () => {
    let entered!: () => void;
    let release!: () => void;
    const began = new Promise<void>(resolve => { entered = resolve; });
    storage.write.mockImplementationOnce((key, value) => new Promise(resolve => {
      entered();
      release = () => { values.set(key, value); resolve(); };
    }));
    return { began, release: () => release() };
  };
  return { journal, newJournal, storage, values, onWrite, heldWrite, tick: () => { now += 1; } };
}

it('serializes immutable snapshots, drains edits during a flush and separates owner/article keys', async () => {
  const { journal, storage, values, heldWrite, tick } = fixture();
  const hold = heldWrite();
  const mutable = { title: 'A first' };
  journal.schedule('A:article1', JSON.stringify(mutable));
  mutable.title = 'not the original';
  const first = journal.flush('A:article1');
  expect(journal.flush('A:article1')).toBe(first);
  await hold.began;
  journal.schedule('A:article1', JSON.stringify({ title: 'A newest' }));
  journal.schedule('B:article2', JSON.stringify({ title: 'B only' }));
  const second = journal.flush('B:article2');
  tick();
  expect(storage.write).toHaveBeenCalledTimes(1);
  hold.release();
  await expect(first).resolves.toBe(true);
  await expect(second).resolves.toBe(true);
  expect(JSON.parse(storage.write.mock.calls[0][1])).toEqual({ data: { title: 'A first' }, timestamp: 123 });
  expect(JSON.parse(values.get('A:article1')!)).toEqual({ data: { title: 'A newest' }, timestamp: 124 });
  expect(JSON.parse(values.get('B:article2')!)).toEqual({ data: { title: 'B only' }, timestamp: 124 });
});

it('queues clear behind in-flight writes without resurrecting old content or losing new edits', async () => {
  const { journal, storage, values, heldWrite } = fixture();
  const hold = heldWrite();
  journal.schedule('A', '{"title":"old"}');
  const flush = journal.flush('A');
  await hold.began;
  const clear = journal.clear('A');
  journal.schedule('A', '{"title":"after clear"}');
  journal.schedule('B', '{"title":"other"}');
  hold.release();
  await clear;
  await flush;
  await journal.flushAll();
  expect(storage.remove).toHaveBeenCalledTimes(1);
  expect(storage.remove).toHaveBeenCalledWith('A');
  expect(JSON.parse(values.get('A')!).data.title).toBe('after clear');
  expect(JSON.parse(values.get('B')!).data.title).toBe('other');
});

it('reports quota failure for its exact key, retains the latest pending edit and drains on retry/unmount', async () => {
  const { journal, storage, values, onWrite } = fixture();
  const full = new Error('quota');
  storage.write.mockRejectedValueOnce(full);
  journal.schedule('A', '{"title":"unsaved"}');
  await expect(journal.flush('A')).resolves.toBe(false);
  expect(onWrite).toHaveBeenCalledWith('A', full, undefined);
  expect(values.has('A')).toBe(false);
  journal.schedule('B', '{"title":"other owner"}');
  await expect(journal.flushAll()).resolves.toEqual([true, true]);
  expect(JSON.parse(values.get('A')!).data.title).toBe('unsaved');
  expect(JSON.parse(values.get('B')!).data.title).toBe('other owner');
  expect(onWrite).toHaveBeenCalledWith('A', null, undefined);
  expect(onWrite).toHaveBeenCalledWith('B', null, undefined);
});

it('drains an edit scheduled while an initially empty flush waits behind other storage', async () => {
  const { journal, values } = fixture();
  let release!: () => void;
  let entered!: () => void;
  const began = new Promise<void>(resolve => { entered = resolve; });
  const blocker = journal.run(() => new Promise<void>(resolve => { entered(); release = resolve; }));
  await began;
  const flush = journal.flush('A');
  journal.schedule('A', '{"title":"arrived during barrier"}');
  release();
  await blocker;
  await expect(flush).resolves.toBe(true);
  expect(JSON.parse(values.get('A')!).data.title).toBe('arrived during barrier');
});

it('never acknowledges a serialization failure as a saved latest edit', async () => {
  const { journal, storage, values, onWrite } = fixture();
  journal.schedule('A', '{"title":"last safe"}');
  await journal.flush('A');
  const error = new Error('serialization');
  journal.scheduleFailure('A', error);
  await expect(journal.flush('A')).resolves.toBe(false);
  expect(onWrite).toHaveBeenLastCalledWith('A', error, undefined);
  expect(storage.write).toHaveBeenCalledTimes(1);
  expect(JSON.parse(values.get('A')!).data.title).toBe('last safe');
  journal.schedule('A', '{"title":"valid again"}');
  await expect(journal.flush('A')).resolves.toBe(true);
  expect(JSON.parse(values.get('A')!).data.title).toBe('valid again');
});

it('finishes the old editor drain before a remounted editor can read or write the same key', async () => {
  const { journal, newJournal, values, heldWrite } = fixture();
  const hold = heldWrite();
  journal.schedule('A', '{"title":"first old"}');
  const old = journal.flush('A');
  await hold.began;
  journal.schedule('A', '{"title":"last old"}');
  const unmount = journal.flushAll();
  const reopened = newJournal();
  const observed = reopened.run(({ read }) => read('A'));
  reopened.schedule('A', '{"title":"new editor"}');
  const newest = reopened.flush('A');
  hold.release();
  await old;
  await unmount;
  expect(JSON.parse((await observed)!).data.title).toBe('last old');
  await newest;
  expect(JSON.parse(values.get('A')!).data.title).toBe('new editor');
});

it('a rejected removal never wedges the lane or falsely prevents later durable edits', async () => {
  const { journal, storage, values } = fixture();
  journal.schedule('A', '{"title":"prior"}');
  await journal.flush('A');
  storage.remove.mockRejectedValueOnce(new Error('remove denied'));
  await expect(journal.clear('A')).rejects.toThrow('remove denied');
  expect(JSON.parse(values.get('A')!).data.title).toBe('prior');
  journal.schedule('A', '{"title":"newer"}');
  await expect(journal.flush('A')).resolves.toBe(true);
  expect(JSON.parse(values.get('A')!).data.title).toBe('newer');
});

it('reports the exact immutable scheduled lifetime even for a same-key replacement', async () => {
  const { journal, onWrite, heldWrite } = fixture();
  const old = {}, fresh = {};
  const hold = heldWrite();
  journal.schedule('A', '{"title":"old"}', old);
  const oldFlush = journal.flush('A');
  await hold.began;
  journal.schedule('A', '{"title":"new"}', fresh);
  hold.release();
  await oldFlush;
  expect(onWrite.mock.calls).toEqual([['A', null, old], ['A', null, fresh]]);
});
