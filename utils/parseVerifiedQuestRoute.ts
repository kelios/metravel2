import type { VerifiedQuestRoute } from './verifiedQuestRoute';

const ROW_KEYS = ['distance_m', 'mode', 'source_kind', 'checked_on', 'scope', 'route_revision', 'stairs', 'steep_slope', 'step_free'];

export function parseVerifiedQuestRoute(value: unknown): VerifiedQuestRoute | null | undefined {
    if (value === null) return null;
    if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
    const row = value as Record<string, unknown>;
    const keys = Object.keys(row);
    if (keys.length !== ROW_KEYS.length || ROW_KEYS.some(key => !keys.includes(key))) return undefined;
    const date = row.checked_on;
    if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return undefined;
    const timestamp = Date.parse(date + 'T00:00:00Z');
    if (!Number.isFinite(timestamp) || new Date(timestamp).toISOString().slice(0, 10) !== date) return undefined;
    const distance = row.distance_m;
    if (distance !== null && (typeof distance !== 'number' || !Number.isSafeInteger(distance) || distance < 0 || distance > 10_000_000)) return undefined;
    if (row.mode !== 'walk' && row.mode !== 'bike' && row.mode !== 'mixed') return undefined;
    if (row.source_kind !== 'survey' && row.source_kind !== 'verified_trace' && row.source_kind !== 'official_route') return undefined;
    if (row.scope !== 'full_numbered_route' || typeof row.route_revision !== 'string' || !/^[1-9]\d{0,18}$/.test(row.route_revision)) return undefined;
    const flag = (item: unknown): item is boolean | null => item === null || typeof item === 'boolean';
    if (!flag(row.stairs) || !flag(row.steep_slope) || !flag(row.step_free)) return undefined;
    if (distance === null && row.stairs === null && row.steep_slope === null && row.step_free === null) return undefined;
    return {
        distance_m: distance, mode: row.mode, source_kind: row.source_kind, checked_on: date,
        scope: row.scope, route_revision: row.route_revision, stairs: row.stairs, steep_slope: row.steep_slope, step_free: row.step_free,
    };
}
