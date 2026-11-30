/* global module */

const UNUSABLE_SEGMENTS = new Set(['', 'null', 'undefined', 'nan', 'none', 'false']);

/**
 * Приводит значение к сегменту пути. Возвращает `null`, если сегмент непригоден
 * для навигации: пусто, не-конечное число или строковый литерал пустоты.
 */
function normalizeRouteSegment(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : null;
  if (value == null || typeof value === 'object') return null;
  const raw = String(value).trim();
  if (UNUSABLE_SEGMENTS.has(raw.toLowerCase())) return null;
  return raw;
}

module.exports = { normalizeRouteSegment };
