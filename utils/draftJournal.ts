/** Per-editor durable journal: snapshots are immutable serialized data, never
 * read again from a mutable form. One FIFO per storage adapter orders reads,
 * writes, removals and whole drains, including an editor remount in this process.
 * Pending edits, timers and flush promises belong to their exact owner/article
 * key. This is not a cross-tab distributed lock. */
type Storage = {
  read: (key: string) => Promise<string | null>;
  write: (key: string, value: string) => Promise<void>;
  remove: (key: string) => Promise<void>;
};
type Snapshot = ({ readonly data: string } | { readonly error: Error }) & { readonly lifetime?: object };
type Options = {
  storage: Storage;
  now: () => number;
  debounceMs: number;
  record: (key: string, data: string, timestamp: number) => string;
  onWrite: (key: string, error: Error | null, lifetime?: object) => void;
};

const lanes = new WeakMap<Storage, { tail: Promise<void> }>();

export function createDraftJournal({ storage, now, debounceMs, record, onWrite }: Options) {
  let lane = lanes.get(storage);
  if (!lane) { lane = { tail: Promise.resolve() }; lanes.set(storage, lane); }
  const queue = lane;
  const pending = new Map<string, Snapshot>();
  const timers = new Map<string, ReturnType<typeof setTimeout>>();
  const draining = new Map<string, { revision: number; promise: Promise<boolean> }>();
  const revisions = new Map<string, number>();
  const revision = (key: string) => revisions.get(key) ?? 0;
  const run = <T>(operation: (storage: Storage) => Promise<T>): Promise<T> => {
    const next = queue.tail.then(() => operation(storage));
    queue.tail = next.then(() => undefined, () => undefined);
    return next;
  };
  const cancelTimer = (key: string) => {
    const timer = timers.get(key);
    if (timer !== undefined) clearTimeout(timer);
    timers.delete(key);
  };
  // Only called inside the FIFO. A drain holds its place until all its edits
  // are durable; another mounted instance cannot read/write in the middle.
  const write = async (key: string, snapshot: Snapshot): Promise<boolean> => {
    try {
      if ('error' in snapshot) throw snapshot.error;
      await storage.write(key, record(key, snapshot.data, now()));
      if (pending.get(key) === snapshot) pending.delete(key);
      onWrite(key, null, snapshot.lifetime);
      return true;
    } catch (error) {
      onWrite(key, error instanceof Error ? error : new Error('Draft storage write failed'), snapshot.lifetime);
      return false;
    }
  };
  const flush = (key: string): Promise<boolean> => {
    const epoch = revision(key);
    const existing = draining.get(key);
    if (existing?.revision === epoch) return existing.promise;
    const promise = run(async () => {
      while (revision(key) === epoch) {
        cancelTimer(key);
        const snapshot = pending.get(key);
        if (!snapshot) return true;
        if (!await write(key, snapshot)) return false;
        // A newer edit may have arrived while storage was pending.
      }
      // A clear is queued after this drain. Edits scheduled after the clear
      // belong to its new revision and must not be written before removal.
      return true;
    });
    const entry = { revision: epoch, promise };
    draining.set(key, entry);
    const finish = () => { if (draining.get(key) === entry) draining.delete(key); };
    void promise.then(finish, finish);
    return promise;
  };
  const scheduleSnapshot = (key: string, snapshot: Snapshot) => {
    pending.set(key, snapshot);
    cancelTimer(key);
    // Arm even when a drain is settling; it will cancel this timer if it
    // takes the snapshot, and otherwise the edit still has a durable path.
    timers.set(key, setTimeout(() => {
      timers.delete(key);
      void run(async () => {
        if (pending.get(key) === snapshot) await write(key, snapshot);
      });
    }, debounceMs));
  };
  const clear = (key: string, current = () => true) => {
    cancelTimer(key);
    pending.delete(key);
    revisions.set(key, revision(key) + 1);
    return run(async ({ remove }) => { if (current()) await remove(key); });
  };
  const flushAll = () => Promise.all(Array.from(pending.keys(), flush));
  return {
    schedule: (key: string, data: string, lifetime?: object) => scheduleSnapshot(key, { data, lifetime }),
    scheduleFailure: (key: string, error: Error, lifetime?: object) => scheduleSnapshot(key, { error, lifetime }),
    flush, flushAll, clear, run,
  };
}
