/** Ordered sampled coordinates are the only raw-data identity. Route-specific
 * transport mode, original point index and distance do not belong in this cache. */
const MAX_SAMPLES = 60;
const MAX_RAW_CACHE_ENTRIES = 50;
const RAW_TIMEOUT_MS = 10_000;
type ElevationQuery = Readonly<{ key: string; latitudes: string; longitudes: string; count: number }>;
type RawResult = { kind: 'ready'; elevations: readonly number[] } | { kind: 'rate-limited' } | { kind: 'unavailable' };
const unavailable: RawResult = { kind: 'unavailable' };

export function buildOpenMeteoElevationQuery(coords: readonly (readonly [number, number])[]): ElevationQuery | null {
  if (!coords.length || coords.length > MAX_SAMPLES || coords.some(([lat, lng]) =>
    !Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180)) return null;
  const latitudes = coords.map(([lat]) => lat.toFixed(5)).join(',');
  const longitudes = coords.map(([, lng]) => lng.toFixed(5)).join(',');
  return Object.freeze({ key: `${latitudes}:${longitudes}`, latitudes, longitudes, count: coords.length });
}

type RawEntry = { controller: AbortController; promise: Promise<RawResult>; callers: number; settled: boolean };
const completed = new Map<string, Extract<RawResult, { kind: 'ready' }>>();
const inFlight = new Map<string, RawEntry>();

async function runTransport(query: ElevationQuery, controller: AbortController): Promise<RawResult> {
  if (controller.signal.aborted) return unavailable;
  const timeout = setTimeout(() => controller.abort(), RAW_TIMEOUT_MS);
  let finishAbort!: () => void;
  const aborted = new Promise<RawResult>(resolve => { finishAbort = () => resolve(unavailable); });
  controller.signal.addEventListener('abort', finishAbort, { once: true });
  try {
    const request = async (): Promise<RawResult> => {
      try {
        const response = await fetch(`https://api.open-meteo.com/v1/elevation?latitude=${query.latitudes}&longitude=${query.longitudes}`, { signal: controller.signal });
        if (response.status === 429) return { kind: 'rate-limited' };
        if (!response.ok || controller.signal.aborted) return unavailable;
        const raw: unknown = await response.json();
        const elevations = (raw as { elevation?: unknown } | null)?.elevation;
        if (!Array.isArray(elevations) || elevations.length !== query.count || elevations.some(value => typeof value !== 'number' || !Number.isFinite(value))) return unavailable;
        return { kind: 'ready', elevations: Object.freeze([...elevations]) };
      } catch { return unavailable; }
    };
    return await Promise.race([request(), aborted]);
  } finally {
    clearTimeout(timeout);
    controller.signal.removeEventListener('abort', finishAbort);
  }
}

/** A caller can detach without canceling another user of the same request.
 * `allowNewRequest` is the caller's existing pacing policy; cached/pending data
 * does not consume another network allowance. Failures are never cached. */
export function requestOpenMeteoElevation(query: ElevationQuery, options: {
  signal?: AbortSignal;
  allowNewRequest?: () => boolean;
} = {}): Promise<RawResult> {
  if (options.signal?.aborted) return Promise.resolve(unavailable);
  const cached = completed.get(query.key);
  if (cached) {
    completed.delete(query.key);
    completed.set(query.key, cached);
    return Promise.resolve(cached);
  }
  let entry = inFlight.get(query.key);
  if (!entry) {
    if (inFlight.size >= MAX_RAW_CACHE_ENTRIES || (options.allowNewRequest && !options.allowNewRequest())) return Promise.resolve(unavailable);
    const controller = new AbortController();
    const pending: RawEntry = { controller, callers: 0, settled: false, promise: Promise.resolve(unavailable) };
    pending.promise = Promise.resolve().then(() => runTransport(query, controller)).then(result => {
      pending.settled = true;
      if (inFlight.get(query.key) === pending) {
        inFlight.delete(query.key);
        if (result.kind === 'ready' && !controller.signal.aborted) {
          if (completed.size >= MAX_RAW_CACHE_ENTRIES) completed.delete(completed.keys().next().value!);
          completed.set(query.key, result);
        }
      }
      return result;
    });
    entry = pending;
    inFlight.set(query.key, pending);
  }
  const attached = entry;
  attached.callers++;
  return new Promise<RawResult>(resolve => {
    let released = false;
    const finish = (result: RawResult) => {
      if (released) return;
      released = true;
      options.signal?.removeEventListener('abort', detach);
      attached.callers--;
      if (attached.callers === 0 && !attached.settled) {
        if (inFlight.get(query.key) === attached) inFlight.delete(query.key);
        attached.controller.abort();
      }
      resolve(result);
    };
    const detach = () => finish(unavailable);
    options.signal?.addEventListener('abort', detach, { once: true });
    if (options.signal?.aborted) detach();
    void attached.promise.then(finish);
  });
}
