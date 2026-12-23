/** Longitude helpers for display geometry; never mutate stored WGS84 coordinates. */
export function wrapLongitude(lng: number): number {
  return lng >= -180 && lng <= 180 ? lng : ((lng + 180) % 360 + 360) % 360 - 180;
}

export function nearestWorldLongitude(lng: number, reference: number): number {
  return lng + 360 * Math.round((reference - lng) / 360);
}

/** Minimal arc containing all valid canonical longitudes, expressed near the canonical world. */
export function minimalLongitudeArc(values: readonly number[]): { west: number; east: number } {
  const sorted = [...values].sort((a, b) => a - b);
  let largest = -1;
  let west = sorted[0];
  let east = sorted[sorted.length - 1];
  for (let i = 0; i < sorted.length; i++) {
    const next = sorted[(i + 1) % sorted.length] + (i + 1 === sorted.length ? 360 : 0);
    if (next - sorted[i] > largest) {
      largest = next - sorted[i];
      west = sorted[(i + 1) % sorted.length];
      east = sorted[i] + (i + 1 === sorted.length ? 0 : 360);
    }
  }
  const midpoint = (west + east) / 2;
  const shift = wrapLongitude(midpoint) - midpoint;
  return { west: west + shift, east: east + shift };
}

export function wrappedBoundsReference(bounds: [[number, number], [number, number]] | null): number | undefined {
  if (!bounds || (bounds[0][1] >= -180 && bounds[1][1] <= 180)) return undefined;
  return (bounds[0][1] + bounds[1][1]) / 2;
}
