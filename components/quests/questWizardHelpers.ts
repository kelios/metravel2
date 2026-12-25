import { Image, Linking, Platform } from 'react-native'

import { openExternalUrl } from '@/utils/externalLinks'
import { showToastMessage } from '@/utils/toast'
import {
  buildGoogleMapsUrl,
  buildOpenStreetMapUrl,
  buildOrganicMapsUrl,
  buildWazeUrl,
  buildYandexNaviUrl,
} from '@/components/MapPage/Map/mapLinks'

import { confirmAction } from '@/utils/confirmAction'

import { translate as i18nT } from '@/i18n'


export type QuestMapApp = 'google' | 'apple' | 'yandex' | 'organic' | 'mapsme' | 'waze' | 'osm'

type QuestMapPoint = {
  lat: number
  lng: number
  title?: string
}

const QUEST_MAP_PROTOCOLS = [
  'http:',
  'https:',
  'geo:',
  'om:',
  'organicmaps:',
  'mapsme:',
  'waze:',
  'yandexnavi:',
  'yandexmaps:',
] as const

export const notifyQuest = (message: string) => {
  void showToastMessage({ text1: message, type: 'info', visibilityTime: 2500 })
}

const FILES_OPEN_WITH_MIN_IOS = 26

/**
 * После системного меню GPX. «Файлы» на iOS 26+ по нажатию предлагают одно
 * приложение, а список открывается только удержанием файла. На более старых iOS
 * (приложение ставится с 16.4) такого пункта меню нет, поэтому нет и подсказки.
 * `shareAsync` не сообщает, что выбрали в меню, поэтому подсказка начинается с условия.
 */
export const notifyQuestGpxReady = (message: string) => {
  if (Platform.OS === 'ios' && parseInt(String(Platform.Version), 10) >= FILES_OPEN_WITH_MIN_IOS) {
    void showToastMessage({
      text1: message,
      text2: i18nT('quests:components.quests.questWizardHelpers.gpxFilesHint'),
      type: 'info',
      visibilityTime: 8000,
    })
    return
  }
  notifyQuest(message)
}

// #1555/#2127: подтверждение квеста — общий `confirmAction` (web `ConfirmDialog`,
// native системный Alert) с подписями квеста «ОК»/«Отмена».
export const confirmQuestAsync = (title: string, message: string, signal?: AbortSignal): Promise<boolean> =>
  confirmAction({
    title,
    message,
    confirmText: i18nT('quests:components.quests.questWizardHelpers.ok_eaabc1d8'),
    cancelText: i18nT('common:action.cancel'),
    ...(signal ? { signal } : {}),
  })

export const resolveQuestUri = (src: any | undefined): string | undefined => {
  if (!src) return undefined
  if (typeof src === 'string') return src
  // @ts-ignore -- Image.resolveAssetSource is a RN internal API not in public type declarations
  return Image.resolveAssetSource?.(src)?.uri
}

export const detectQuestMapApps = async () => {
  let hasOrganic = false
  let hasMapsme = false

  try {
    const om = await Linking.canOpenURL('om://map')
    const om2 = await Linking.canOpenURL('organicmaps://')
    hasOrganic = Boolean(om || om2)
  } catch {
    hasOrganic = false
  }

  try {
    const mm = await Linking.canOpenURL('mapsme://map')
    hasMapsme = Boolean(mm)
  } catch {
    hasMapsme = false
  }

  return { hasOrganic, hasMapsme }
}

const openQuestMapCandidates = async (candidates: Array<string | undefined>) => {
  for (const url of candidates) {
    if (!url) continue
    try {
      const opened = await openExternalUrl(url, { allowedProtocols: [...QUEST_MAP_PROTOCOLS] })
      if (opened) return true
    } catch {
      // Ignore failed attempts and continue with fallbacks.
    }
  }

  notifyQuest(i18nT('quests:components.quests.questWizardHelpers.ne_udalos_otkryt_karty_proverte_chto_ustanov_a0858d1f'))
  return false
}

export const openQuestMap = async (point: QuestMapPoint, app: QuestMapApp) => {
  const { lat, lng } = point
  const name = encodeURIComponent(point.title || 'Point')
  const coord = `${lat},${lng}`
  const urls = {
    google: buildGoogleMapsUrl(coord),
    apple: `http://maps.apple.com/?ll=${lat},${lng}`,
    yandex: buildYandexNaviUrl(coord),
    organic_best: buildOrganicMapsUrl(coord, point.title),
    organic_web: `https://omaps.app/map?v=1&ll=${lat},${lng}&n=${name}`,
    mapsme: `mapsme://map?ll=${lat},${lng}&zoom=17&n=${name}`,
    geo: Platform.OS === 'android' ? `geo:${lat},${lng}?q=${lat},${lng}(${name})` : undefined,
    waze: buildWazeUrl(coord),
    osm: buildOpenStreetMapUrl(coord),
  } as const

  if (app === 'organic') {
    return openQuestMapCandidates([urls.organic_best, urls.organic_web, urls.geo, urls.google])
  }
  if (app === 'mapsme') {
    return openQuestMapCandidates([urls.mapsme, urls.geo, urls.google])
  }
  if (app === 'waze') return openQuestMapCandidates([urls.waze, urls.google])
  if (app === 'osm') return openQuestMapCandidates([urls.osm])
  return openQuestMapCandidates([urls[app]])
}

export const copyQuestCoords = async (point: Pick<QuestMapPoint, 'lat' | 'lng'>) => {
  // Clipboard callers must not traverse the map/widget media barrel.
  const Clipboard = await import('expo-clipboard')
  await Clipboard.setStringAsync(`${point.lat.toFixed(6)}, ${point.lng.toFixed(6)}`)
  notifyQuest(i18nT('quests:components.quests.questWizardHelpers.koordinaty_skopirovany_38015d96'))
}
