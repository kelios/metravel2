import type { OfflineContentType } from './types';

export type OfflineResumeEntry = {
  key: string;
  type: OfflineContentType;
  sourceId: string;
  route: string;
  title: string;
  startedAt: number;
  includePhotos: boolean;
};

export interface OfflineOperationJournal {
  read(): Promise<OfflineResumeEntry[]>;
  write(entries: OfflineResumeEntry[]): Promise<void>;
}
