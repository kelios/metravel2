import type {
  DedupePolicy, ImportIssue, ImportPointsResult, ImportPreviewPoint, ImportPreviewResult,
} from '@/types/userPoints';
import { isValidCoordinate } from '@/utils/coordinateValidator';

// Keep wire names at the boundary. All fields are untrusted until narrowed.
type Fields<K extends string> = Partial<Record<K, unknown>>;
type SummaryWire = Fields<'total_parsed' | 'totalParsed' | 'parsed' | 'created' | 'imported'
  | 'updated' | 'updated_count' | 'updatedCount' | 'skipped' | 'skipped_count' | 'skippedCount'
  | 'duplicates' | 'valid' | 'warnings' | 'errors'>;
type EnvelopeWire = SummaryWire & Fields<'dry_run' | 'dryRun' | 'import_id' | 'importId' | 'id'
  | 'dedupe_policy' | 'dedupePolicy' | 'source' | 'points_preview' | 'pointsPreview' | 'points' | 'summary'>;
type PointWire = Fields<'latitude' | 'longitude' | 'name' | 'description' | 'address' | 'color'
  | 'status' | 'source' | 'original_id' | 'originalId' | 'category_ids' | 'categoryIds'>;

const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
const text = (value: unknown) => typeof value === 'string' && value.trim() ? value : null;
const count = (value: unknown) => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : null;
const array = (value: unknown): unknown[] => Array.isArray(value) ? value : [];

function alias<T>(...values: T[]): T | null {
  const present = values.filter(value => value !== undefined);
  return present.length && present.every(value => value === present[0]) ? present[0] : null;
}

export class InvalidImportResponse extends Error {}

function envelope(raw: unknown, preview: boolean) {
  const wire: EnvelopeWire = record(raw);
  const flags = [wire.dry_run, wire.dryRun].filter(value => value !== undefined);
  if ((preview && !flags.length) || flags.some(value => value !== preview)) throw new InvalidImportResponse();
  const policy = alias(wire.dedupe_policy, wire.dedupePolicy);
  const dedupePolicy: DedupePolicy | null = policy === 'merge' || policy === 'skip' || policy === 'duplicate' ? policy : null;
  const importId = text(alias(wire.import_id, wire.importId) ?? wire.id);
  const summary: SummaryWire = record(wire.summary);
  return { wire, summary, meta: { importId, dedupePolicy } };
}

function issue(raw: unknown): ImportIssue {
  const row = record(raw);
  return {
    index: count(row.index),
    name: text(row.name),
    reason: text(raw) ?? text(row.reason) ?? text(row.message),
  };
}

// The server echoes errors in two places. Preserve each occurrence in a
// single source, consuming only matching echoes from the second one.
function diagnostics(top: unknown, nested: unknown) {
  const errors = array(top).map(issue);
  const other = array(nested).map(issue);
  if (!Array.isArray(top) || !Array.isArray(nested)) {
    const confirmed = (top === undefined && Array.isArray(nested)) ||
      (nested === undefined && Array.isArray(top));
    return { errors: errors.concat(other), confirmed };
  }
  const key = ({ index, name, reason }: ImportIssue) => JSON.stringify([index, name, reason]);
  const remaining = new Map<string, number>();
  for (const row of errors) {
    const id = key(row);
    remaining.set(id, (remaining.get(id) ?? 0) + 1);
  }
  for (const row of other) {
    const id = key(row);
    const copies = remaining.get(id) ?? 0;
    if (copies) remaining.set(id, copies - 1);
    else errors.push(row);
  }
  const confirmed = errors.length === top.length && errors.length === nested.length;
  return { errors, confirmed };
}

function counts(main: SummaryWire, summary: SummaryWire = {}) {
  const read = (...keys: (keyof SummaryWire)[]) =>
    count(alias(...keys.flatMap(key => [main[key], summary[key]])));
  return {
    created: read('created', 'imported'),
    updated: read('updated', 'updated_count', 'updatedCount'),
    skipped: read('skipped', 'skipped_count', 'skippedCount'),
    totalParsed: read('total_parsed', 'totalParsed', 'parsed'),
  };
}

function confirmedDuplicates(result: Omit<ImportPointsResult, 'skippedDuplicates'>, summary: SummaryWire) {
  const { dedupePolicy, created, updated, skipped, totalParsed, errors } = result;
  if (dedupePolicy !== 'skip' || created === null || updated !== 0 || skipped === null ||
      totalParsed === null || created + skipped !== totalParsed || skipped < errors.length) return null;
  const positions = new Set<number>();
  for (const { index, reason } of errors) {
    if (index === null || index >= totalParsed || positions.has(index) || !reason) return null;
    positions.add(index);
  }
  const duplicates = skipped - errors.length;
  if (summary.valid !== undefined && summary.valid !== totalParsed - errors.length) return null;
  if (summary.duplicates !== undefined && summary.duplicates !== duplicates) return null;
  return duplicates;
}

function previewPoint(raw: unknown, untitled: string): ImportPreviewPoint[] {
  const point: PointWire = record(raw);
  const { latitude, longitude } = point;
  if (typeof latitude !== 'number' || typeof longitude !== 'number' || !isValidCoordinate(latitude, longitude)) return [];
  return [{
    latitude, longitude,
    name: text(point.name) ?? untitled,
    description: text(point.description),
    address: text(point.address),
    color: text(point.color) ?? 'brown',
    status: text(point.status) ?? 'planned',
    source: text(point.source) ?? '',
    originalId: text(point.original_id ?? point.originalId),
    categoryIds: array(point.category_ids ?? point.categoryIds)
      .filter(id => typeof id === 'string' || count(id) !== null).map(String),
  }];
}

export function decodeImportPreview(raw: unknown, untitled: string): ImportPreviewResult {
  const { wire, summary, meta } = envelope(raw, true);
  const rows = wire.points_preview ?? wire.pointsPreview ?? wire.points;
  return {
    ...meta, dryRun: true,
    source: text(wire.source) ?? '',
    points: array(rows).flatMap(row => previewPoint(row, untitled)),
    summary: {
      ...counts(summary),
      errors: diagnostics(wire.errors, summary.errors).errors,
      valid: count(summary.valid),
      duplicates: count(summary.duplicates),
      warnings: array(summary.warnings).flatMap(row => issue(row).reason ?? []),
    },
  };
}

export function decodeImportCommit(raw: unknown): ImportPointsResult {
  const { wire, summary, meta } = envelope(raw, false);
  const { errors, confirmed } = diagnostics(wire.errors, summary.errors);
  const result = { ...meta, ...counts(wire, summary), errors };
  // Only legacy responses carry a list of created points instead of a count.
  if (wire.created === undefined && summary.created === undefined && wire.imported === undefined &&
      summary.imported === undefined && Array.isArray(wire.points)) {
    if (wire.points.every(point => Object.keys(record(point)).length > 0)) result.created = wire.points.length;
  }
  return { ...result, skippedDuplicates: confirmed ? confirmedDuplicates(result, summary) : null };
}
