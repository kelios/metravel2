import { createWeatherProvenanceStore, parseWeatherCalculationSeconds, parseWeatherProvenance, summarizeWeatherCalculationTimes } from '@/utils/mapWeatherProvenance'
import { weatherLayerMetadata } from '@/components/MapPage/weatherLayerMetadata'

it('strict provider epoch seconds and unknown values; bounds bridge summaries', () => {
  for (const invalid of [undefined,null,0,-1,'1766000000',1766000000000,Infinity,NaN]) {
    expect(parseWeatherCalculationSeconds(invalid)).toBeNull()
  }
  const summary=summarizeWeatherCalculationTimes([1766000000,1766000100,undefined])
  expect(summary).toEqual({knownCount:2,unknownCount:1,earliest:1766000000,latest:1766000100})
  expect(parseWeatherProvenance(summary,16)).toEqual(summary)
  expect(parseWeatherProvenance({...summary,knownCount:17},16)).toBeNull()
  expect(parseWeatherProvenance({...summary,earliest:1766000200},16)).toBeNull()
})

it('only numeric label data can show actual time, other raster layers and missing/disabled labels show unknown', () => {
  const summary=summarizeWeatherCalculationTimes([1766000000,1766000100,undefined])
  const labels=weatherLayerMetadata('weather-temp-labels',true,summary)
  expect(labels).toContain('OpenWeather')
  expect(labels).toContain('UTC')
  expect(labels).not.toEqual(weatherLayerMetadata('weather-temp-labels',false,summary))
  for (const id of ['weather-temp','weather-clouds','weather-precip']) {
    expect(weatherLayerMetadata(id,true,summary)).not.toContain('UTC')
    expect(weatherLayerMetadata(id,true,summary)).toEqual(weatherLayerMetadata('weather-temp-labels',false,summary))
  }
  expect(weatherLayerMetadata('osm-poi',true,summary)).toBeNull()
})

it('per-map snapshots never share data and unchanged summaries do not notify', () => {
  const a=createWeatherProvenanceStore(),b=createWeatherProvenanceStore()
  const changed=jest.fn()
  const stop=a.reader.subscribe(changed)
  a.publish(summarizeWeatherCalculationTimes([1766000000]))
  expect(b.reader.getSnapshot().knownCount).toBe(0)
  a.publish(summarizeWeatherCalculationTimes([1766000000]))
  expect(changed).toHaveBeenCalledTimes(1)
  a.reset()
  expect(changed).toHaveBeenCalledTimes(2)
  stop()
})
