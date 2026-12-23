/** Provider calculation timestamp (OpenWeather Current Weather: dt, Unix UTC),
 * never receipt time, tile cache time or a guessed validity period. */
export type WeatherProvenance = Readonly<{
  knownCount: number
  unknownCount: number
  earliest: number | null
  latest: number | null
}>

export const EMPTY_WEATHER_PROVENANCE: WeatherProvenance = Object.freeze({
  knownCount:0, unknownCount:0, earliest:null, latest:null,
})

export const parseWeatherCalculationSeconds = (value:unknown): number|null =>
  typeof value === 'number' && Number.isSafeInteger(value) && value > 0 && value < 4_102_444_800 ? value : null

export function summarizeWeatherCalculationTimes(times: Iterable<unknown>): WeatherProvenance {
  let knownCount=0, unknownCount=0, earliest:number|null=null, latest:number|null=null
  for (const raw of times) {
    const time=parseWeatherCalculationSeconds(raw)
    if (time === null) { unknownCount++; continue }
    knownCount++
    earliest=earliest === null ? time : Math.min(earliest,time)
    latest=latest === null ? time : Math.max(latest,time)
  }
  return { knownCount,unknownCount,earliest,latest }
}

/** Per-map read-only store, not a global cache; timestamps contain no location. */
export type WeatherProvenanceReader = {
  getSnapshot:()=>WeatherProvenance
  subscribe:(listener:()=>void)=>()=>void
}
export function createWeatherProvenanceStore() {
  let snapshot=EMPTY_WEATHER_PROVENANCE
  const listeners=new Set<()=>void>()
  const publish=(next:WeatherProvenance) => {
    if (snapshot.knownCount===next.knownCount && snapshot.unknownCount===next.unknownCount &&
        snapshot.earliest===next.earliest && snapshot.latest===next.latest) return
    snapshot=next
    for (const listener of listeners) listener()
  }
  return {
    reader:{
      getSnapshot:()=>snapshot,
      subscribe:(listener:()=>void)=>{ listeners.add(listener);return ()=>{listeners.delete(listener)} },
    } satisfies WeatherProvenanceReader,
    publish,
    reset:()=>publish(EMPTY_WEATHER_PROVENANCE),
  }
}

export function parseWeatherProvenance(value:unknown, maxCells:number): WeatherProvenance|null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const { knownCount, unknownCount, earliest, latest } = value as Record<string,unknown>
  if (typeof knownCount!=='number' || typeof unknownCount!=='number' ||
      !Number.isSafeInteger(knownCount) || !Number.isSafeInteger(unknownCount) ||
      knownCount<0 || unknownCount<0 || knownCount+unknownCount>maxCells) return null
  if (!knownCount) return earliest===null && latest===null ? { knownCount,unknownCount,earliest:null,latest:null } : null
  const first=parseWeatherCalculationSeconds(earliest), last=parseWeatherCalculationSeconds(latest)
  return first!==null && last!==null && first<=last ? {knownCount,unknownCount,earliest:first,latest:last} : null
}
