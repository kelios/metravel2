import AsyncStorage from '@react-native-async-storage/async-storage'
import { Platform } from 'react-native'

import { translate as i18nT } from '@/i18n'
import { formatDistance } from '@/utils/distanceCalculator'
import { STORAGE_PENDING_CATALOG_SELECTION } from '@/utils/questCatalogSelection'

import { getQuestLocationQuality, loadExpoLocation } from './QuestsScreen.helpers'

type QuestCatalogCoords = { lat: number; lng: number; accuracyMeters: number | null }

export type QuestCatalogLocationResult =
  | { coords: QuestCatalogCoords }
  | { failure: string }

/** `auto` — каталог открылся сам; `manual` — человек нажал «Рядом» или открыл карту. */
export type QuestCatalogLocationMode = 'auto' | 'manual'

/** Для выбора «что рядом» хватает недавней позиции с точностью до района города. */
const LAST_KNOWN_MAX_AGE_MS = 10 * 60 * 1000
const LAST_KNOWN_ACCURACY_M = 3000
const AUTO_POSITION_TIMEOUT_MS = 8000

type DevicePosition = { coords: { latitude: number; longitude: number; accuracy: number | null } }

const toCatalogCoords = ({ coords: { latitude, longitude, accuracy } }: DevicePosition): QuestCatalogCoords => ({
  lat: latitude,
  lng: longitude,
  accuracyMeters: typeof accuracy === 'number' && Number.isFinite(accuracy) && accuracy > 0 ? accuracy : null,
})

/**
 * Тихая позиция при открытии каталога (#5467). Любой отказ — `null`, без сообщений:
 * человек ничего не просил. Системный вопрос задаётся только в приложении и только
 * пока на него не отвечали; сайт сам разрешения не спрашивает.
 */
async function requestQuietLocation(isCancelled: () => boolean): Promise<QuestCatalogLocationResult | null> {
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    const Location = await loadExpoLocation()
    let { status } = await Location.getForegroundPermissionsAsync()
    if (isCancelled()) return null
    if (status === 'undetermined' && Platform.OS !== 'web') {
      ({ status } = await Location.requestForegroundPermissionsAsync())
    }
    if (isCancelled() || status !== 'granted') return null
    const position = await Location.getLastKnownPositionAsync({
      maxAge: LAST_KNOWN_MAX_AGE_MS,
      requiredAccuracy: LAST_KNOWN_ACCURACY_M,
    }) ?? await Promise.race([
      Location.getCurrentPositionAsync({
        accuracy: Location.LocationAccuracy.Balanced,
        // Поля браузерного Geolocation API: expo-location передаёт их как есть.
        ...(Platform.OS === 'web' ? { maximumAge: LAST_KNOWN_MAX_AGE_MS } : null),
      }),
      new Promise<null>((resolve) => { timer = setTimeout(() => resolve(null), AUTO_POSITION_TIMEOUT_MS) }),
    ])
    // Срез, переданный с другого экрана, — выбор человека: автовход уступает ему.
    if (!position || await AsyncStorage.getItem(STORAGE_PENDING_CATALOG_SELECTION)) return null
    return isCancelled() ? null : { coords: toCatalogCoords(position) }
  } catch {
    // Автовход необязателен: без позиции каталог открывается целиком.
    return null
  } finally {
    clearTimeout(timer)
  }
}

/**
 * Позиция игрока для «Рядом» и карты каталога (#2389: отдельный чанк, грузится
 * по этим действиям). `null` — запрос отменён до определения позиции.
 */
export async function requestQuestCatalogLocation(
  isCancelled: () => boolean,
  mode: QuestCatalogLocationMode = 'manual',
): Promise<QuestCatalogLocationResult | null> {
  if (mode === 'auto') return requestQuietLocation(isCancelled)
  try {
    const Location = await loadExpoLocation()
    const { status } = await Location.requestForegroundPermissionsAsync()
    if (isCancelled()) return null
    if (status !== 'granted') {
      return { failure: i18nT('quests:screens.tabs.QuestsScreen.geolokatsiya_zapreschena_pokazyvaem_ves_kata_b7ae192f') }
    }
    const pos = await Location.getCurrentPositionAsync({
      accuracy: Location.LocationAccuracy.Balanced,
    })
    if (isCancelled()) return null
    return { coords: toCatalogCoords(pos) }
  } catch (error) {
    console.warn('Error requesting nearby location', error)
    return { failure: i18nT('quests:screens.tabs.QuestsScreen.ne_udalos_opredelit_mestopolozhenie_proverte_34451827') }
  }
}

/** Подпись точности позиции «Рядом» (#3379: живёт в этом чанке, а не в стартовом каталоге). */
export function describeQuestLocationQuality(accuracyMeters: number | null | undefined): string {
  const quality = getQuestLocationQuality(accuracyMeters)
  if (quality === 'precise') return i18nT('quests:screens.tabs.QuestsScreen.locationPrecise')
  return quality === 'approximate'
    ? i18nT('quests:screens.tabs.QuestsScreen.locationApproximate')
    : i18nT('quests:screens.tabs.QuestsScreen.locationUnknown')
}

/** Рядом пусто: каталог показан целиком от ближайших, и человеку сказано почему. */
export function describeQuestNearbyEmpty(radiusKm: number): string {
  return i18nT('quests:screens.tabs.QuestsScreen.nearbyEmptyShowingAll', { value1: formatDistance(radiusKm) })
}
