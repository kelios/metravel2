import type {
  OfflineContentType,
  OfflinePackageOperation,
} from './types';
import { createUuidV4 } from '@/utils/uuid';
import defaultJournal from './offlineOperationJournal';
import type { OfflineOperationJournal, OfflineResumeEntry } from './offlineOperationJournal.types';

type OperationListener = () => void;
type ProgressReporter = (done: number, total: number) => void;
type OperationRunner<T> = (signal: AbortSignal, report: ProgressReporter, operationId?: string) => Promise<T>;

type OperationMeta = {
  key: string;
  type: OfflineContentType;
  sourceId: string | number;
  route: string;
  title: string;
  publicResume?: boolean;
  includePhotos?: boolean;
};

type RetryEntry = {
  meta: OperationMeta;
  runner: OperationRunner<unknown>;
};

const errorCodeOf = (error: unknown): string => {
  const message = error instanceof Error ? error.message : String(error ?? '');
  if (/storage|quota|disk.?full/i.test(message)) return 'OFFLINE_STORAGE_FULL';
  return message.trim() || 'OFFLINE_SAVE_FAILED';
};

const CLEANUP_FAILED = 'OFFLINE_JOURNAL_CLEANUP_FAILED';

type PendingCleanup = { entry: OfflineResumeEntry; write?: Promise<void> };

class OfflineOperations {
  private listeners = new Set<OperationListener>();
  private operations = new Map<string, OfflinePackageOperation>();
  private controllers = new Map<string, AbortController>();
  private retries = new Map<string, RetryEntry>();
  private journalEntries = new Map<string, OfflineResumeEntry>();
  private cleanupPending = new Map<string, PendingCleanup>();
  private hydration?: Promise<void>;
  private writes = Promise.resolve();

  constructor(private journal: OfflineOperationJournal | null = null) {}

  hydrate(): Promise<void> {
    if (!this.journal) return Promise.resolve();
    if (!this.hydration) {
      this.hydration = this.journal.read().then(async entries => {
        for (const entry of entries) {
          if (!this.operations.has(entry.key)) this.journalEntries.set(entry.key, entry);
        }
        for (const entry of [...this.journalEntries.values()]) {
          if (this.operations.has(entry.key) || this.journalEntries.get(entry.key) !== entry) continue;
          // Never infer completion from an older ready copy or a timestamp.
          if (entry.operationId && this.journal?.reconcile) {
            const committed = await this.journal.reconcile(entry).catch(() => false);
            if (this.journalEntries.get(entry.key) !== entry || this.operations.has(entry.key)) continue;
            if (committed) {
              await this.forgetJournal(entry.key).catch(() => undefined);
              continue;
            }
          }
          this.operations.set(entry.key, {
            key: entry.key, type: entry.type, sourceId: entry.sourceId,
            route: entry.route, title: entry.title, startedAt: entry.startedAt,
            status: 'failed', errorCode: 'OFFLINE_OPERATION_INTERRUPTED', done: 0, total: 1,
            resumeIncludePhotos: entry.includePhotos,
          });
        }
        this.emit();
      }).catch(error => { this.hydration = undefined; throw error; });
    }
    return this.hydration;
  }

  private persistJournal(): Promise<void> {
    if (!this.journal) return Promise.resolve();
    const snapshot = Array.from(this.journalEntries.values());
    const write = () => this.journal!.write(snapshot);
    const next = this.writes.then(write, write);
    this.writes = next.catch(() => undefined);
    return next;
  }

  private forgetJournal(key: string): Promise<void> {
    let pending = this.cleanupPending.get(key);
    if (!pending) {
      const entry = this.journalEntries.get(key);
      if (!entry) return Promise.resolve();
      this.journalEntries.delete(key);
      pending = { entry };
      this.cleanupPending.set(key, pending);
    }
    if (pending.write) return pending.write;
    const cleanup = pending;
    const { entry } = cleanup;
    cleanup.write = this.persistJournal().then(() => {
      if (this.cleanupPending.get(key) !== cleanup) return;
      this.cleanupPending.delete(key);
      if (this.operations.get(key)?.errorCode === CLEANUP_FAILED) {
        this.operations.delete(key);
        this.emit();
      }
    }).catch(error => {
      if (this.cleanupPending.get(key) === cleanup && !this.controllers.has(key)) {
        // No claim that cancellation/cleanup survived process death while
        // durable storage rejects writes. Offer cleanup retry, never download.
        this.operations.set(key, {
          key, type: entry.type, sourceId: entry.sourceId, route: entry.route,
          title: entry.title, startedAt: entry.startedAt, status: 'failed',
          errorCode: CLEANUP_FAILED, done: 0, total: 1,
        });
        this.emit();
      }
      throw error;
    }).finally(() => { cleanup.write = undefined; });
    return cleanup.write;
  }

  subscribe(listener: OperationListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  list(): OfflinePackageOperation[] {
    return Array.from(this.operations.values()).sort((left, right) => right.startedAt - left.startedAt);
  }

  get(key: string): OfflinePackageOperation | null {
    return this.operations.get(key) ?? null;
  }

  private emit(): void {
    this.listeners.forEach((listener) => listener());
  }

  async run<T>(meta: OperationMeta, runner: OperationRunner<T>): Promise<T> {
    if (this.journal) await this.hydrate();
    if (this.cleanupPending.has(meta.key)) await this.forgetJournal(meta.key);
    this.controllers.get(meta.key)?.abort();
    const controller = new AbortController();
    this.controllers.set(meta.key, controller);
    this.retries.set(meta.key, { meta, runner: runner as OperationRunner<unknown> });
    this.operations.set(meta.key, {
      key: meta.key,
      type: meta.type,
      sourceId: String(meta.sourceId),
      route: meta.route,
      title: meta.title,
      status: 'downloading',
      done: 0,
      total: 1,
      errorCode: null,
      startedAt: Date.now(),
    });
    this.emit();
    const operationId = this.journal && meta.publicResume ? createUuidV4() : undefined;
    if (operationId) {
      this.journalEntries.set(meta.key, {
        operationId,
        key: meta.key, type: meta.type, sourceId: String(meta.sourceId), route: meta.route,
        title: meta.title.slice(0, 240), startedAt: this.operations.get(meta.key)!.startedAt,
        includePhotos: Boolean(meta.includePhotos),
      });
    }

    const report = (done: number, total: number) => {
      if (this.controllers.get(meta.key) !== controller) return;
      const current = this.operations.get(meta.key);
      if (!current) return;
      this.operations.set(meta.key, {
        ...current,
        done: Math.max(0, done),
        total: Math.max(1, total),
      });
      this.emit();
    };

    try {
      if (this.journal && meta.publicResume) await this.persistJournal();
      if (controller.signal.aborted) {
        throw Object.assign(new Error('OFFLINE_OPERATION_ABORTED'), { name: 'AbortError' });
      }
      const result = await runner(controller.signal, report, operationId);
      if (controller.signal.aborted) {
        throw Object.assign(new Error('OFFLINE_OPERATION_ABORTED'), { name: 'AbortError' });
      }
      if (this.controllers.get(meta.key) === controller) {
        this.controllers.delete(meta.key);
        this.operations.delete(meta.key);
        this.retries.delete(meta.key);
        this.emit();
        await this.forgetJournal(meta.key).catch(() => undefined);
      }
      return result;
    } catch (error) {
      if (this.controllers.get(meta.key) !== controller) throw error;
      this.controllers.delete(meta.key);
      if (controller.signal.aborted || (error as { name?: string } | null)?.name === 'AbortError') {
        this.operations.delete(meta.key);
        this.retries.delete(meta.key);
        this.emit();
        await this.forgetJournal(meta.key).catch(() => undefined);
        throw error;
      }
      const current = this.operations.get(meta.key);
      if (current) {
        this.operations.set(meta.key, {
          ...current,
          status: 'failed',
          errorCode: errorCodeOf(error),
        });
        this.emit();
      }
      throw error;
    }
  }

  cancel(key: string): void {
    const controller = this.controllers.get(key);
    controller?.abort();
    this.controllers.delete(key);
    this.operations.delete(key);
    this.retries.delete(key);
    this.emit();
    void this.forgetJournal(key).catch(() => undefined);
  }

  async retry(key: string): Promise<unknown> {
    if (this.cleanupPending.has(key)) {
      await this.forgetJournal(key);
      return null;
    }
    const entry = this.retries.get(key);
    if (!entry) return null;
    return this.run(entry.meta, entry.runner);
  }

  clear(key: string): void {
    this.controllers.get(key)?.abort();
    this.controllers.delete(key);
    this.operations.delete(key);
    this.retries.delete(key);
    this.emit();
    void this.forgetJournal(key).catch(() => undefined);
  }
}

export const offlineOperations = new OfflineOperations(defaultJournal);
export { OfflineOperations };
