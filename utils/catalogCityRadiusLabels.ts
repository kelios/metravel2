import { translate as i18nT } from '@/i18n'
import { formatNumber } from '@/i18n/format'
import { CATALOG_RADIUS_PRESETS, normalizeCatalogRadius } from './catalogCityRadius'

export const catalogRadiusLabel = (km: string) =>
  i18nT('travel:components.listTravel.catalogRadius.limit', { value1: formatNumber(Number(km)) })

export const catalogRadiusOptions = (selected?: string) => {
  const values = [...new Set([...CATALOG_RADIUS_PRESETS.map(String), normalizeCatalogRadius(selected)].filter((value): value is string => !!value))]
  return values.map(id => ({ id, name: catalogRadiusLabel(id) }))
}
