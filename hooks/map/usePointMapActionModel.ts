import { useMemo } from 'react'
import {
  buildAppleMapsUrl, buildGoogleMapsUrl, buildOpenStreetMapUrl, buildOrganicMapsUrl,
  buildTelegramShareUrl, buildWazeUrl, buildYandexMapsUrl, buildYandexNaviUrl,
} from '@/components/MapPage/Map/mapLinks'
import { openExternalUrlInNewTab } from '@/utils/externalLinks'
import { showToast } from '@/utils/toast'
import { translate as i18nT } from '@/i18n'

type PointMapOpener = (url: string, errorText: string) => Promise<void>
const openPointMapUrl: PointMapOpener = async (url, errorText) => {
  if (!url) return
  const opened = await openExternalUrlInNewTab(url)
  if (!opened) void showToast({ type: 'info', text1: errorText, position: 'bottom' })
}

export interface PointMapActions {
  onShareTelegram: () => void
  onOpenGoogleMaps: () => void
  onOpenAppleMaps: () => void
  onOpenOrganicMaps: () => void
  onOpenWaze: () => void
  onOpenYandexMaps: () => void
  onOpenYandexNavi: () => void
  onOpenOpenStreetMap: () => void
}

/** Navigation-only model. Popup-specific layout, copy, editing and access remain with each caller. */
export function usePointMapActionModel({
  coord, label, open = openPointMapUrl,
}: { coord?: string | null; label?: string; open?: PointMapOpener }): PointMapActions {
  return useMemo(() => ({
    onShareTelegram: () => {
      if (coord) void open(buildTelegramShareUrl(coord), i18nT('map:components.UserPoints.UserPointsMapPointMarker.ne_udalos_podelitsya_1ff7407d'))
    },
    onOpenGoogleMaps: () => {
      if (coord) void open(buildGoogleMapsUrl(coord), i18nT('map:components.UserPoints.UserPointsMapPointMarker.ne_udalos_otkryt_google_maps_a2ca522b'))
    },
    onOpenAppleMaps: () => {
      if (coord) void open(buildAppleMapsUrl(coord), i18nT('map:components.UserPoints.UserPointsMapPointMarker.ne_udalos_otkryt_apple_maps_c57c17b9'))
    },
    onOpenOrganicMaps: () => {
      if (coord) void open(buildOrganicMapsUrl(coord, label), i18nT('map:components.UserPoints.UserPointsMapPointMarker.ne_udalos_otkryt_organic_maps_87cc6b2d'))
    },
    onOpenWaze: () => {
      if (coord) void open(buildWazeUrl(coord), i18nT('map:components.UserPoints.UserPointsMapPointMarker.ne_udalos_otkryt_waze_d35ab6c9'))
    },
    onOpenYandexMaps: () => {
      if (coord) void open(buildYandexMapsUrl(coord), i18nT('map:components.UserPoints.UserPointsMapPointMarker.ne_udalos_otkryt_yandeks_karty_860260b8'))
    },
    onOpenYandexNavi: () => {
      if (coord) void open(buildYandexNaviUrl(coord), i18nT('map:components.UserPoints.UserPointsMapPointMarker.ne_udalos_otkryt_yandeks_navigator_d112999a'))
    },
    onOpenOpenStreetMap: () => {
      if (coord) void open(buildOpenStreetMapUrl(coord), i18nT('map:components.UserPoints.UserPointsMapPointMarker.ne_udalos_otkryt_openstreetmap_342ea6e3'))
    },
  }), [coord, label, open])
}
