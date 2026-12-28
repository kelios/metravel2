import type { OfflineContentType } from './types';

export type OfflineResumeEntry = {
  key: string;
  type: OfflineContentType;
  sourceId: string;
  route: string;
  title: string;
  startedAt: number;
  operationId?: string;
  includePhotos: boolean;
};

export interface OfflineOperationJournal {
  reconcile?(entry: OfflineResumeEntry): Promise<boolean>;
  read(): Promise<OfflineResumeEntry[]>;
  write(entries: OfflineResumeEntry[]): Promise<void>;
}
