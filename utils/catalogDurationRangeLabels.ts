import { translate as i18nT } from '@/i18n'

export const durationRangeOptions = () => [
  { id:'2-3', name:i18nT('travel:components.listTravel.utils.filterGroups.duration2to3') },
  { id:'4-7', name:i18nT('travel:components.listTravel.utils.filterGroups.duration4to7') },
  { id:'8-plus', name:i18nT('travel:components.listTravel.utils.filterGroups.duration8plus') },
  { id:'unknown', name:i18nT('travel:components.listTravel.utils.filterGroups.durationUnknown') },
]
