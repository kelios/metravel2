import type { DedupePolicy, ImportPreviewPoint } from '@/types/userPoints';
import { isValidCoordinate } from '@/utils/coordinateValidator';

export interface ImportIssue {
  index: number | null;
  name: string | null;
  reason: string | null;
}
interface ScopedImportCounts {
  totalParsed: number | null;
  created: number | null;
  updated: number | null;
  skipped: number | null;
  errors: ImportIssue[];
}
export interface ScopedImportPointsResult extends ScopedImportCounts {
  importId: string | null;
  source: string | null;
  dedupePolicy: DedupePolicy | null;
  skippedDuplicates: number | null;
  receiptConfirmed: boolean;
}
export interface ScopedImportPreviewResult {
  importId: string | null;
  dryRun: true;
  source: string;
  dedupePolicy: DedupePolicy | null;
  points: ImportPreviewPoint[];
  summary: ScopedImportCounts & { valid: number | null; duplicates: number | null; warnings: string[] };
  receiptConfirmed: boolean;
}

// Keep wire names at the boundary. All fields are untrusted until narrowed.
type Fields<K extends string> = Partial<Record<K, unknown>>;
type SummaryWire = Fields<'total_parsed' | 'totalParsed' | 'parsed' | 'created' | 'imported'
  | 'updated' | 'updated_count' | 'updatedCount' | 'skipped' | 'skipped_count' | 'skippedCount'
  | 'duplicates' | 'valid' | 'warnings' | 'errors'>;
type EnvelopeWire = SummaryWire & Fields<'expected_owner' | 'dry_run' | 'dryRun' | 'import_id' | 'importId' | 'id'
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

// Scope/phase must be proven before any private response data can be returned
// to the caller. Metadata/count failures after proof leave a diagnostic only.
export class InvalidScopedImportReceipt extends Error {}
const importSources = new Set(['google_maps', 'osm', 'geojson', 'gpx', 'kml', 'kmz']);
const uuidV4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

function envelope(raw: unknown, expectedOwner: string, preview: boolean, requestedPolicy: DedupePolicy) {
  const wire: EnvelopeWire = record(raw);
  const flags = [wire.dry_run, wire.dryRun].filter(value => value !== undefined);
  if (wire.expected_owner !== expectedOwner || wire.dry_run !== preview ||
      flags.some(value => value !== preview)) throw new InvalidScopedImportReceipt();
  const policy = alias(wire.dedupe_policy, wire.dedupePolicy);
  // Canonical scoped receipt names are required. Optional compatibility aliases
  // must agree and may not substitute for the canonical requested policy.
  const dedupePolicy: DedupePolicy | null = wire.dedupe_policy === policy &&
    (policy === 'merge' || policy === 'skip' || policy === 'duplicate') ? policy : null;
  // The paired backend returns both UUID aliases. Do not recover from an
  // unrelated 'id' or invent a receipt when either canonical alias is absent.
  const id = text(alias(wire.import_id, wire.importId));
  const importId = id && wire.import_id === id && wire.importId === id && id.length === 36 && uuidV4.test(id) ? id : null;
  const source = typeof wire.source === 'string' && importSources.has(wire.source) ? wire.source : null;
  const summary: SummaryWire = record(wire.summary);
  return { wire, summary, policyConfirmed: dedupePolicy === requestedPolicy, meta: { importId, dedupePolicy, source } };
}

function issue(raw: unknown): ImportIssue {
  const row = record(raw);
  return {
    index: count(row.index),
    name: text(row.name),
    reason: text(raw) ?? text(row.reason) ?? text(row.message),
  };
}

function isCanonicalIssue(raw: unknown): boolean {
  const row = record(raw);
  const reason = text(row.reason);
  return count(row.index) !== null && reason !== null &&
    (row.message === undefined || row.message === reason) &&
    (row.name === undefined || row.name === null || typeof row.name === 'string');
}

// The server echoes errors in two places. Preserve each occurrence in a
// single source, consuming only matching echoes from the second one.
function diagnostics(top: unknown, nested: unknown) {
  const errors = array(top).map(issue);
  const other = array(nested).map(issue);
  if (!Array.isArray(top) || !Array.isArray(nested)) {
    const confirmed = (top === undefined && Array.isArray(nested)) ||
      (nested === undefined && Array.isArray(top));
    const valid = [...array(top), ...array(nested)].every(isCanonicalIssue);
    return { errors: errors.concat(other), confirmed: confirmed && valid };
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
  const confirmed = errors.length === top.length && errors.length === nested.length &&
    top.every(isCanonicalIssue) && nested.every(isCanonicalIssue);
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

function confirmedDuplicates(result: Omit<ScopedImportPointsResult, 'skippedDuplicates' | 'receiptConfirmed'>, summary: SummaryWire) {
  const { dedupePolicy, created, updated, skipped, totalParsed, errors } = result;
  if (dedupePolicy !== 'skip' || created === null || updated !== 0 || skipped === null ||
      totalParsed === null || created + skipped !== totalParsed || skipped < errors.length) return null;
  const positions = new Set<number>();
  for (const { index, reason } of errors) {
    if (index === null || index >= totalParsed || positions.has(index) || !reason) return null;
    positions.add(index);
  }
  const duplicates = skipped - errors.length;
  if (count(summary.valid) !== totalParsed - errors.length) return null;
  if (count(summary.duplicates) !== duplicates) return null;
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

function confirmedPositions(errors: ImportIssue[], total: number) {
  const positions = new Set<number>();
  for (const { index, reason } of errors) {
    if (index === null || index >= total || positions.has(index) || !reason) return false;
    positions.add(index);
  }
  return true;
}

export function decodeScopedImportPreview(raw: unknown, expectedOwner: string, requestedPolicy: DedupePolicy, untitled: string): ScopedImportPreviewResult {
  const { wire, summary, meta, policyConfirmed } = envelope(raw, expectedOwner, true, requestedPolicy);
  const rows = wire.points_preview;
  const points = array(rows).flatMap(row => previewPoint(row, untitled));
  // Canonical scoped preview always includes points_preview. Additional legacy
  // aliases may only echo it, never silently supply or replace missing rows.
  const rowAliasesAgree = [wire.pointsPreview, wire.points]
    .every(value => value === undefined || JSON.stringify(value) === JSON.stringify(rows));
  const diagnosticsResult = diagnostics(wire.errors, summary.errors);
  const result = {
    ...counts(wire, summary),
    errors: diagnosticsResult.errors,
    valid: count(summary.valid),
    duplicates: count(summary.duplicates),
    warnings: array(summary.warnings).flatMap(row => issue(row).reason ?? []),
  };
  const { totalParsed, valid, created, updated, skipped, duplicates, errors } = result;
  const receiptConfirmed = Boolean(meta.importId && meta.source && policyConfirmed && Array.isArray(rows) &&
    rows.length === points.length && rowAliasesAgree &&
    Array.isArray(summary.errors) && diagnosticsResult.confirmed &&
    totalParsed !== null && valid !== null && duplicates !== null && valid === points.length &&
    summary.total_parsed === totalParsed && summary.created === 0 && summary.updated === 0 && summary.skipped === skipped &&
    totalParsed === valid + errors.length && created === 0 && updated === 0 &&
    duplicates <= valid && skipped === errors.length + (meta.dedupePolicy === 'skip' ? duplicates : 0) &&
    confirmedPositions(errors, totalParsed));
  return { ...meta, dryRun: true, source: meta.source ?? '', points, summary: result, receiptConfirmed };
}

export function decodeScopedImportCommit(raw: unknown, expectedOwner: string, requestedPolicy: DedupePolicy): ScopedImportPointsResult {
  const { wire, summary, meta, policyConfirmed } = envelope(raw, expectedOwner, false, requestedPolicy);
  const { errors, confirmed } = diagnostics(wire.errors, summary.errors);
  const result = { ...meta, ...counts(wire, summary), errors };
  const { totalParsed, created, updated, skipped } = result;
  // Both sources are part of the scoped commit receipt. Missing/contradictory
  // aliases remain unknown, not zero or a count inferred from a legacy list.
  const top = counts(wire);
  const nested = counts(summary);
  const duplicates = count(summary.duplicates);
  const receiptConfirmed = Boolean(meta.importId && meta.source && policyConfirmed &&
    totalParsed !== null && created !== null && updated !== null && skipped !== null &&
    wire.totalParsed === totalParsed && wire.total_parsed === totalParsed &&
    summary.total_parsed === totalParsed && top.totalParsed === totalParsed && nested.totalParsed === totalParsed &&
    wire.created === created && summary.created === created && top.created === created && nested.created === created &&
    wire.updated === updated && summary.updated === updated && top.updated === updated && nested.updated === updated &&
    wire.skipped === skipped && summary.skipped === skipped && top.skipped === skipped && nested.skipped === skipped &&
    created + updated + skipped === totalParsed && skipped >= errors.length &&
    (requestedPolicy === 'merge' || updated === 0) &&
    (requestedPolicy === 'skip' || skipped === errors.length) &&
    count(summary.valid) === totalParsed - errors.length && duplicates !== null && duplicates <= totalParsed &&
    Array.isArray(wire.errors) && Array.isArray(summary.errors) && confirmed &&
    confirmedPositions(errors, totalParsed));
  return {
    ...result, receiptConfirmed,
    skippedDuplicates: receiptConfirmed ? confirmedDuplicates(result, summary) : null,
  };
}

export function canConfirmScopedImport(result: ScopedImportPointsResult, preview: ScopedImportPreviewResult): boolean {
  const { created, updated, skipped, totalParsed, errors } = result;
  return result.receiptConfirmed && preview.receiptConfirmed &&
    result.importId !== null && result.source !== null && result.source === preview.source &&
    result.dedupePolicy !== null && result.dedupePolicy === preview.dedupePolicy &&
    totalParsed !== null && totalParsed > 0 && totalParsed === preview.summary.totalParsed &&
    created !== null && updated !== null && skipped !== null &&
    created + updated + skipped === totalParsed && skipped >= errors.length &&
    (result.dedupePolicy === 'merge' || updated === 0) &&
    (result.dedupePolicy === 'skip' || skipped === errors.length);
}
