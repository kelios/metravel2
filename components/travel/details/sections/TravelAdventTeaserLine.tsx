import { memo, useCallback, useEffect, useState } from 'react'
import { Platform } from 'react-native'
import type { Href } from 'expo-router'

import {
  ADVENT_MAIN_DOORS,
  ADVENT_ROUTE,
  getAdventNow,
  isAdventAnnounceWindow,
  isAdventCampaignWindow,
  isoDateToLocalMidnight,
} from '@/constants/advent'
import { useLocalCalendarDate } from '@/hooks/useLocalCalendarDate'
import { translate as i18nT } from '@/i18n'
import { sendAnalyticsEvent } from '@/utils/analytics'
import { useTravelLoaderPayload } from '../travelLoaderData'
import TravelTeaserLinkRow from './TravelTeaserLinkRow'

export type TravelAdventTeaser =
  | { kind: 'announce'; day: null }
  | { kind: 'door'; day: number }
  | { kind: 'campaign'; day: null }

/**
 * Что сказать о календаре в этот местный день: анонс, дверца дня (1–24 декабря)
 * или общий зов после 24-го, пока открыты бонусные дверцы. Вне окна — ничего.
 */
export function resolveTravelAdventTeaser(date: Date): TravelAdventTeaser | null {
  if (isAdventAnnounceWindow(date)) return { kind: 'announce', day: null }
  if (!isAdventCampaignWindow(date)) return null
  const day = date.getDate()
  return date.getMonth() === 11 && day <= ADVENT_MAIN_DOORS ? { kind: 'door', day } : { kind: 'campaign', day: null }
}

/**
 * #3563: строка-вход в адвент-календарь в начале статьи, рядом со строкой квестов.
 * Половина гостей приходит из поиска прямо на статью и дальше не идёт, а прочие
 * входы (баннер главной, меню) им не видны.
 *
 * Сайт: строка есть уже в серверном HTML — день берётся из `renderedOn` загрузчика,
 * поэтому она не появляется позже и не сдвигает текст, который начали читать до
 * загрузки скриптов (#2772). После монтирования день сверяется с местной датой
 * клиента: меняется разве что номер дверцы около полуночи. Без даты сервера
 * (предпросмотр по номеру, сборка без SSR) строка рисуется только после
 * монтирования — иначе гидратация разошлась бы с HTML.
 * Приложение гидратации не знает и сразу берёт местную дату.
 */
function TravelAdventTeaserLine() {
  const renderedOn = useTravelLoaderPayload()?.renderedOn
  const localDate = useLocalCalendarDate({ readNow: getAdventNow })
  const [mounted, setMounted] = useState(Platform.OS !== 'web')
  useEffect(() => {
    setMounted(true)
  }, [])

  const date = mounted ? localDate : renderedOn ? isoDateToLocalMidnight(renderedOn) : null
  const teaser = date ? resolveTravelAdventTeaser(date) : null
  return teaser ? <TravelAdventTeaserLink teaser={teaser} /> : null
}

function TravelAdventTeaserLink({ teaser }: { teaser: TravelAdventTeaser }) {
  const handlePress = useCallback(() => {
    sendAnalyticsEvent('TravelClick_Advent', { day: teaser.day, announce: teaser.kind === 'announce' })
  }, [teaser])

  const label = teaser.kind === 'door'
    ? i18nT('travel:components.travel.details.sections.TravelAdventTeaserLine.todayDoor', { day: teaser.day })
    : teaser.kind === 'announce'
      ? i18nT('travel:components.travel.details.sections.TravelAdventTeaserLine.announce')
      : i18nT('travel:components.travel.details.sections.TravelAdventTeaserLine.campaign')

  return (
    <TravelTeaserLinkRow
      href={ADVENT_ROUTE as Href}
      label={label}
      icon="gift"
      onPress={handlePress}
      testID="travel-advent-teaser"
    />
  )
}

export default memo(TravelAdventTeaserLine)
