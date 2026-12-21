import { Platform } from 'react-native'

import { addressSearchFailureKind, type AddressSearchFailure, type AddressSearchResult } from '@/api/addressSearch'
import { getActiveLocale, translate as i18nT } from '@/i18n'
import { regionDisplayName } from '@/utils/countryDisplayName'

/**
 * #4118/#4449: текст отказа шлюза адресного поиска — один на все поверхности
 * (подсказки «Старт/Финиш», поиск города на карте и в каталоге, геокод «Моих
 * точек»). Лимит и недоступная служба называются прямо: такой отказ не должен
 * читаться как «ничего не найдено».
 */
const FAILURE_MESSAGE_KEYS = {
  connection: 'map:components.MapPage.AddressSearch.ne_udalos_vypolnit_poisk_proverte_soedinenie_d006a955',
  limited: 'map:addressSearch.failure.limited',
  unavailable: 'map:addressSearch.failure.unavailable',
} as const satisfies Record<AddressSearchFailure, string>

export const addressSearchFailureText = (failure: AddressSearchFailure): string =>
  i18nT(FAILURE_MESSAGE_KEYS[failure])

export const addressSearchFailureMessage = (error: unknown): string =>
  addressSearchFailureText(addressSearchFailureKind(error))

/**
 * Вторая строка подсказки: улица отдельно от названия, затем место и страна.
 * Страна без названия (нет `Intl.DisplayNames` в Android-сборке) опускается, а
 * не подменяется кодом «PL» (#4449).
 */
export const addressSearchResultDetails = (result: AddressSearchResult): string => {
  const country = result.countryCode ? regionDisplayName(result.countryCode, getActiveLocale()) : null
  return [result.street, result.locality, country].filter(Boolean).join(', ')
}

/**
 * Данные шлюза — OpenStreetMap (ODbL) в обоих режимах (Photon и Nominatim):
 * подпись правообладателя стоит у каждого списка результатов. Формулировка
 * провайдера и потому не переводится (#4118, #4449).
 */
export const ADDRESS_SEARCH_OSM_ATTRIBUTION = '© OpenStreetMap contributors'

/**
 * #4449: подсказка «нажмите Enter / Найти», когда подсказок на лету нет
 * (кириллица) или они пусты. Текст про Enter — там, где есть клавиатура с
 * Enter (web); на native — про кнопку «Найти» (она же клавиша клавиатуры
 * `returnKeyType="search"`). Вёрстка одна, различается только подпись.
 */
export const addressSearchSubmitHint = (): string =>
  i18nT(Platform.OS === 'web' ? 'map:addressSearch.submit.hintKeyboard' : 'map:addressSearch.submit.hintTouch')
