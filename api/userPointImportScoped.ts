import type { DocumentPickerAsset } from 'expo-document-picker';
import { apiClient } from './client';
import { expectedOwnerHeaders } from './expectedOwnerRequest';
import { buildImportFormData, type ImportOptions } from './userPoints';
import { decodeScopedImportCommit, decodeScopedImportPreview } from './pointImportCodec';
import { translate as i18nT } from '@/i18n';

type FileInput = File | DocumentPickerAsset;
export type ScopedImportOptions = ImportOptions & { owner: string; assertCurrent: () => void };

async function upload(file: FileInput, options: ScopedImportOptions, dryRun: boolean) {
  const { owner, assertCurrent } = options;
  // Always send the policy we actually intend, including the default.
  const dedupePolicy = options.dedupePolicy ?? 'merge';
  if (dedupePolicy !== 'merge' && dedupePolicy !== 'skip' && dedupePolicy !== 'duplicate') {
    throw Object.assign(new Error('Invalid import policy'), { name: 'AbortError' });
  }
  // Syntax-check captured owner before touching the local file. Existing
  // scoped client attaches the real expected-owner header on this exact route.
  expectedOwnerHeaders(owner);
  assertCurrent();
  const body = await buildImportFormData(file, { ...options, dedupePolicy }, dryRun);
  assertCurrent();
  const raw = await apiClient.uploadFormData<unknown>('/user-points/import-owner-v1/execute/', body, 'POST', undefined, {
    expectedOwner: owner, assertCurrent, retryTransient: false, retryAuth: false,
  });
  assertCurrent();
  return { raw, owner, assertCurrent, dedupePolicy };
}

export const scopedUserPointImport = {
  async previewImport(file: FileInput, options: ScopedImportOptions) {
    const { raw, owner, assertCurrent, dedupePolicy } = await upload(file, options, true);
    assertCurrent();
    return decodeScopedImportPreview(raw, owner, dedupePolicy, i18nT('errorsStatic:api.userPoints.untitled'));
  },
  async importPoints(file: FileInput, options: ScopedImportOptions) {
    const { raw, owner, assertCurrent, dedupePolicy } = await upload(file, options, false);
    assertCurrent();
    return decodeScopedImportCommit(raw, owner, dedupePolicy);
  },
};
