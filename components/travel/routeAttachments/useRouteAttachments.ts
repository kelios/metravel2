import { useLayoutEffect, useRef, useState } from 'react';
import * as DocumentPicker from 'expo-document-picker';

import { ApiError } from '@/api/clientErrors';
import { uploadTravelRouteFile } from '@/api/travelRoutes';
import type { TravelRouteFile } from '@/types/travelRoutes';
import { getVerifiedOwnerSession, verifiedOwnerId } from '@/utils/verifiedOwnerSession';
import { type Attachment, inspectAttachment, matchesRoute, MAX_FILES } from './preview';

type Options = {
  travelId?: string | number | null;
  session: string | null;
  routes: TravelRouteFile[];
  refresh: (receipts?: TravelRouteFile[]) => Promise<TravelRouteFile[] | undefined>;
};
type Batch = {
  phase: 'picker' | 'pickerError' | 'reading' | 'overflow' | 'preview' | 'upload' | 'result';
  rows: Attachment[];
  progress?: number;
  controller?: AbortController;
};

// The parent keys this hook by article, upload permission and verified session.
// Keeping the exact batch object also retires stale callbacks within the same editor.
export function useRouteAttachments({ travelId, session, routes, refresh }: Options) {
  const owner = verifiedOwnerId(session);
  const mounted = useRef(false);
  const active = useRef<Batch | null>(null);
  const [batch, setBatch] = useState<Batch | null>(null);
  useLayoutEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      active.current?.controller?.abort();
      active.current = null;
    };
  }, []);
  const current = (value: Batch | null) => mounted.current && !!owner &&
    session === getVerifiedOwnerSession() && active.current === value;
  const update = (value: Batch | null) => {
    active.current = value;
    setBatch(value);
  };

  const select = async (webFiles?: File[]) => {
    if (!current(batch) || (batch && batch.phase !== 'pickerError')) return;
    let files: (File | DocumentPicker.DocumentPickerAsset)[];
    if (webFiles) {
      files = webFiles;
    } else {
      const picker: Batch = { phase: 'picker', rows: [] };
      update(picker);
      try {
        const result = await DocumentPicker.getDocumentAsync({
          type: ['application/gpx+xml', 'application/vnd.google-earth.kml+xml', 'text/xml', '*/*'],
          copyToCacheDirectory: true,
          multiple: true,
        });
        if (!current(picker)) return;
        files = result.assets ?? [];
      } catch {
        if (current(picker)) update({ phase: 'pickerError', rows: [] });
        return;
      }
    }
    if (!files.length) return update(null);
    if (files.length > MAX_FILES) return update({ phase: 'overflow', rows: [] });
    const reading: Batch = { phase: 'reading', rows: [] };
    update(reading);
    const rows: Attachment[] = [];
    for (const file of files) {
      rows.push(await inspectAttachment(file, rows, routes));
      if (!current(reading)) return;
    }
    update({ phase: 'preview', rows });
  };

  const upload = async (retryIndex?: number) => {
    if (!batch || !current(batch) || !owner || !travelId) return;
    if (retryIndex === undefined ? batch.phase !== 'preview' :
      batch.phase !== 'result' || batch.rows[retryIndex]?.status !== 'failed') return;

    // Recheck for attachments from another tab. Until a POST can start,
    // cancel can retire the selection immediately, even if this read stalls.
    const checking: Batch = { phase: 'upload', rows: batch.rows };
    update(checking);
    const inventory = await refresh();
    if (!current(checking)) return;
    if (!inventory) return update(batch);

    const controller = new AbortController();
    const { signal } = controller;
    let running: Batch = { phase: 'upload', rows: batch.rows, controller };
    update(running);
    const patch = (index: number, status: Attachment['status'], progress = 0) => {
      running = { ...running, progress, rows: running.rows.map((row, i) => i === index ? { ...row, status } : row) };
      update(running);
    };
    const assertCurrent = () => {
      if (!current(running) || signal.aborted) throw Object.assign(new Error('Retired upload'), { name: 'AbortError' });
    };
    const receipts: TravelRouteFile[] = [];
    let reconcile = false;
    for (const [index, row] of batch.rows.entries()) {
      if (retryIndex === undefined ? row.status !== 'ready' : index !== retryIndex) continue;
      if (!current(running)) return;
      if (signal.aborted) {
        patch(index, 'cancelled');
        continue;
      }
      if (!row.file || matchesRoute(row, inventory)) {
        patch(index, 'duplicate');
        continue;
      }
      let dispatched = false;
      patch(index, 'sending');
      try {
        const receipt = await uploadTravelRouteFile(travelId, row.file, {
          signal, expectedOwner: owner, assertCurrent,
          beforeDispatch: () => { assertCurrent(); dispatched = true; },
          onProgress: fraction => {
            if (current(running) && !signal.aborted && running.rows[index].status === 'sending') {
              patch(index, 'sending', fraction);
            }
          },
        });
        if (!current(running)) return;
        reconcile = true;
        if (receipt && Number.isSafeInteger(receipt.id) && receipt.id > 0) {
          receipts.push(receipt);
          patch(index, 'sent');
        } else {
          patch(index, 'unknown');
        }
      } catch (error) {
        if (!current(running)) return;
        const rejected = error instanceof ApiError && [400, 401, 403, 404, 409, 413, 415, 422, 429].includes(error.status);
        if (dispatched && !rejected) {
          reconcile = true;
          patch(index, 'unknown');
        } else {
          patch(index, signal.aborted ? 'cancelled' : 'failed');
        }
        // A server-side session mismatch retires the rest of the batch.
        if (error instanceof ApiError && [401, 403, 409].includes(error.status)) controller.abort();
      }
    }
    if (reconcile) await refresh(receipts);
    if (current(running)) update({ phase: 'result', rows: running.rows });
  };

  const cancel = () => {
    if (!batch) return;
    // A progress update may have replaced the rendered snapshot during a tap.
    if (batch.controller && batch.controller === active.current?.controller) batch.controller.abort();
    else if (current(batch)) update(null);
  };
  return { batch, select, upload, cancel, enabled: !!owner && !!travelId };
}
