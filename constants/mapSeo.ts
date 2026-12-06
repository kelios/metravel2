import { translate as i18nT } from '@/i18n'

export const getMapSeoTitle = (city?: string | null): string => {
  const cityName = city?.trim()
  return cityName
    ? i18nT('map:constants.mapSeo.cityTitle', { city: cityName })
    : i18nT('map:constants.mapSeo.title')
}
export const getMapSeoDescription = (): string => i18nT('map:constants.mapSeo.description')
