import { useCallback, useEffect, useRef, useState } from 'react'
import { Platform } from 'react-native'

import { translate as i18nT } from '@/i18n'
import {
  loadGameCardRenderer,
  prepareGameShareArtwork,
  renderGameResultCard,
  shareGameResult,
  type GameCardRenderer,
} from '@/utils/games/gameResultShare'
import { buildCanonicalUrl } from '@/utils/seo'
import { appendQueryParam } from '@/utils/urlParams'
import { getShareUtmMedium } from '@/utils/utm'
import type { GameActivity } from './gameActivity'
import { gameActivityTitle } from './gameActivityText'

export type GameShareStatus = 'idle' | 'busy' | 'copied' | 'failed'
export type GameResult = { score: number; total: number } & (
  | { kind: 'quiz' | 'deck'; revealDifficulty?: never }
  | { kind: 'mini-game'; revealDifficulty?: 'normal' | 'easy' }
)

export function gameResultDifficultyKey(result: GameResult) {
  return result.kind === 'mini-game' && result.revealDifficulty
    ? result.revealDifficulty === 'easy'
      ? 'gamesStatic:miniRevealResultEasy' as const
      : 'gamesStatic:miniRevealResultNormal' as const
    : null
}

/** Difficulty is presentation only, never part of identity, score or share URL. */
export function buildGameResultShareCopy(activityTitle: string, result: GameResult) {
  const key = gameResultDifficultyKey(result)
  const difficulty = key ? i18nT(key) : null
  const title = difficulty ? `${activityTitle} · ${difficulty}` : activityTitle
  const value = `${result.score}/${result.total}`
  const baseLabel = result.kind === 'mini-game' ? i18nT('gamesStatic:miniShare')
    : i18nT(result.kind === 'quiz' ? 'gamesStatic:shareQuizLabel' : 'gamesStatic:shareDeckLabel')
  return {
    title,
    value,
    label: difficulty ? `${baseLabel} · ${difficulty}` : baseLabel,
    text: i18nT('gamesStatic:shareText', { title, value }),
  }
}

/** Знак на штампе финала и на карточке: код страны или первое слово названия. */
export function gameStampMark(activity: Pick<GameActivity, 'countryCodes' | 'title'>): string {
  return activity.countryCodes[0] ?? activity.title.split(/\s+/)[0]?.slice(0, 6) ?? ''
}

/**
 * `utm_source` ссылки «Поделиться результатом» (#4392). В приложениях — `native`: системный лист
 * шаринга, как у достижений и адвента. На сайте конечный канал неизвестен (Web Share API или
 * копирование, `shareOrCopy`) — `share`, как у результата квеста (`QUEST_RESULT_UTM_SOURCE`,
 * `utils/questResultShare.ts`); `utm_medium` у обоих — `referral` (`getShareUtmMedium`).
 */
export function gameShareChannel(os: string = Platform.OS): 'native' | 'share' {
  return os === 'web' ? 'share' : 'native'
}

/** Адрес занятия с UTM шаринга: `utm_campaign=game_<slug>`. */
export function gameShareUrl(activity: Pick<GameActivity, 'id'>, channel: string = gameShareChannel()): string {
  let url = buildCanonicalUrl(`/games/${activity.id}`)
  url = appendQueryParam(url, 'utm_source', channel)
  url = appendQueryParam(url, 'utm_medium', getShareUtmMedium(channel))
  return appendQueryParam(url, 'utm_campaign', `game_${activity.id}`)
}

/**
 * «Поделиться результатом» (#4272): карточка 1080×1350 на сайте, текст со ссылкой в
 * приложениях. Сгенерированная обложка фоном не ставится (`games-round.md` → 3).
 */
export function useGameResultShare(activity: GameActivity, result: GameResult) {
  const [status, setStatus] = useState<GameShareStatus>('idle')
  const renderRef = useRef<GameCardRenderer | null>(null)
  const artworkRef = useRef<HTMLImageElement | null>(null)
  const busy = useRef(false)
  const activityTitle = gameActivityTitle(activity).text
  const value = `${result.score}/${result.total}`
  const cover = activity.coverOrigin === 'generated' ? null : activity.coverUrl
  const mark = gameStampMark(activity)

  useEffect(() => {
    let alive = true
    // Рисовальщик (ленивый чанк карточек адвента) и фон готовятся при показе финала, до нажатия.
    loadGameCardRenderer()
      .then(render => { if (alive) renderRef.current = render })
      .catch(() => undefined)
    prepareGameShareArtwork(cover, { mark, result: value })
      .then(artwork => { if (alive) artworkRef.current = artwork })
      .catch(() => undefined)
    return () => { alive = false }
  }, [cover, mark, value])

  const share = useCallback(async () => {
    if (busy.current) return
    busy.current = true
    setStatus('busy')
    try {
      // Без `await` до шеринга, если рисовальщик готов: жест должен дожить до `navigator.share`.
      const render = renderRef.current ?? (await loadGameCardRenderer().catch(() => null))
      const copy = buildGameResultShareCopy(activityTitle, result)
      const image = renderGameResultCard(render, {
        eyebrow: i18nT('gamesStatic:shareEyebrow'),
        title: copy.title,
        stats: [{ value: copy.value, label: copy.label }],
        footer: buildCanonicalUrl(`/games/${activity.id}`).replace(/^https?:\/\//, ''),
      }, artworkRef.current)
      const outcome = await shareGameResult({
        title: copy.title,
        text: copy.text,
        url: gameShareUrl(activity),
        image,
        filename: `metravel-${activity.id}.png`,
      })
      setStatus(outcome === 'copied' ? 'copied' : outcome === 'failed' ? 'failed' : 'idle')
    } catch {
      setStatus('failed')
    } finally {
      busy.current = false
    }
  }, [activity, result, activityTitle])

  return { status, share }
}
