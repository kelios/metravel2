export function actualViewedAt(value: unknown): number {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/.test(value)) return 0;
    const time = Date.parse(value);
    return Number.isFinite(time) ? time : 0;
}
