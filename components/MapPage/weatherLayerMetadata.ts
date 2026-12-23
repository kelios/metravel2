import { translate as i18nT } from '@/i18n'
import { formatDateTime } from '@/i18n/format'
import { EMPTY_WEATHER_PROVENANCE, type WeatherProvenance } from '@/utils/mapWeatherProvenance'

const WEATHER_LAYERS = new Set(['weather-clouds','weather-precip','weather-temp','weather-temp-labels'])
const formatUtc = (seconds:number) => formatDateTime(seconds*1000,{timeZone:'UTC'})

/** Weather Maps 1.0 raster tiles expose no documented data time. Only the
 * separately fetched current numeric labels have calculation dt metadata. */
export function weatherLayerMetadata(id:string, enabled:boolean, provenance:WeatherProvenance=EMPTY_WEATHER_PROVENANCE): string|null {
  if (!WEATHER_LAYERS.has(id)) return null
  const provider=i18nT('map:weatherProvenance.provider')
  const { earliest, latest, unknownCount } = provenance
  let time=i18nT('map:weatherProvenance.unknown')
  if (id==='weather-temp-labels' && enabled && earliest!==null && latest!==null) {
    time=earliest===latest
      ? i18nT('map:weatherProvenance.calculatedAt',{time:formatUtc(earliest)})
      : i18nT('map:weatherProvenance.calculatedRange',{from:formatUtc(earliest),to:formatUtc(latest)})
    if (unknownCount>0) time+=' · '+i18nT('map:weatherProvenance.someUnknown')
  }
  return provider+' · '+time
}
