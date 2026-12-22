/** Parse an explicit decimal coordinate, never coerce missing values to zero. */
export const parseRouteCoordinate = (value: unknown): number | null => {
  if (typeof value !== 'number' && (typeof value !== 'string' ||
      !/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(value.trim()))) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
};
