import type { OfflineOperationJournal } from './offlineOperationJournal.types';

// Native is the only persistent resume surface. Web and SSR retain the
// existing process-only behavior.
const offlineOperationJournal: OfflineOperationJournal | null = null;
export default offlineOperationJournal;
