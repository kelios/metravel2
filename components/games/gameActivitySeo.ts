import { translate as i18nT } from '@/i18n'
import type { GameActivity } from './gameActivity'
import { gameActivityConditions, gameActivityTitle } from './gameActivityText'

/**
 * Head страницы занятия (#4272): одни строки для серверных метаданных маршрута и для
 * `InstantSEO` экрана после клиентского перехода. Сгенерированная обложка в превью ссылки
 * не ставится: у превью нет подписи «Изображение создано ИИ» (`games-round.md` → 3).
 */
export function gameActivitySeo(activity: GameActivity) {
  const title = gameActivityTitle(activity).text
  const summary = activity.summary || gameActivityConditions(activity)
  const sheet = activity.kind === 'coloring' && activity.sheetCount === null && !!activity.printUrl
  return {
    title: i18nT('gamesStatic:activitySeoTitle', { title }),
    description: summary ? `${title}. ${summary}` : activity.kind === 'worksheet' ? `${title}. ${i18nT('gamesStatic:worksheetPrintNote')}` : sheet ? i18nT('gamesStatic:coloringSheetDescription', { title })
      : i18nT('gamesStatic:activitySeoDescription', { title }),
    canonical: `/games/${activity.id}`,
    image: activity.coverUrl && activity.coverOrigin !== 'generated' ? activity.coverUrl : null,
    imageAlt: title,
  }
}
