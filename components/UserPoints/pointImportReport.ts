import { Platform } from 'react-native';
import { translate as i18nT } from '@/i18n';
import { createUuidV4 } from '@/utils/uuid';
import { formatInteger } from '@/i18n/format';
import type { ImportIssue, ScopedImportPointsResult, ScopedImportPreviewResult } from '@/api/pointImportCodec';
import { downloadBlobOnWeb } from '@/utils/downloadUrlOnWeb';
import { deleteAsync, isShareAvailable, resolveCacheDirectory, shareAsync, writeAsStringAsync } from '@/utils/fileTransfer';

export function issueLine(issue: ImportIssue): string {
  const position = issue.index !== null && issue.index < Number.MAX_SAFE_INTEGER
    ? i18nT('map:components.UserPoints.ImportWizard.reportPoint', { value1: formatInteger(issue.index + 1) })
    : null;
  const reason = issue.reason ?? i18nT('map:components.UserPoints.ImportWizard.noReason');
  return [position, issue.name, reason].filter(Boolean).join(' — ').replace(/[\r\n\t]+/g, ' ');
}

export function importReport(result: ScopedImportPointsResult, preview: ScopedImportPreviewResult) {
  // The backend drops invalid rows from the preview. Only use its names if
  // every source position was accounted for and the commit has the same size.
  const { totalParsed, errors } = result;
  const completePreview = result.receiptConfirmed && preview.receiptConfirmed && preview.summary.errors.length === 0 && totalParsed === preview.summary.totalParsed &&
    totalParsed === preview.points.length && preview.summary.valid === totalParsed;
  const lines = errors.map(issue => {
    const point = completePreview && issue.index !== null ? preview.points[issue.index] : null;
    return issueLine(point && !issue.name ? { ...issue, name: point.name } : issue);
  });
  return { lines, duplicates: result.skippedDuplicates };
}

export async function saveImportReport(lines: string[], current: () => boolean): Promise<boolean> {
  if (!current() || !lines.length) return false;
  const contents = lines.join('\n');
  if (Platform.OS === 'web') {
    return downloadBlobOnWeb(new Blob([contents], { type: 'text/plain;charset=utf-8' }), 'point-errors.txt');
  }
  const directory = resolveCacheDirectory(true);
  if (!directory || !await isShareAvailable() || !current()) return false;
  const uri = directory + 'point-errors-' + createUuidV4() + '.txt';
  let handedOff = false;
  try {
    await writeAsStringAsync(uri, contents);
    if (!current()) return false;
    handedOff = true;
    await shareAsync(uri, { mimeType: 'text/plain', dialogTitle: i18nT('map:components.UserPoints.ImportWizard.saveReport') });
    return true;
  } finally {
    // Android resolves when the chooser closes, before the receiving app
    // necessarily reads its content URI. Keep a short window for that read.
    const remove = () => deleteAsync(uri, { idempotent: true });
    if (handedOff && Platform.OS === 'android') {
      setTimeout(() => { void remove().catch(() => undefined); }, 5 * 60_000);
    } else await remove();
  }
}
