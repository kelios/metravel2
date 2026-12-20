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
  return {
    title: i18nT('gamesStatic:activitySeoTitle', { title }),
    description: summary ? `${title}. ${summary}` : i18nT('gamesStatic:activitySeoDescription', { title }),
    canonical: `/games/${activity.id}`,
    image: activity.coverUrl && activity.coverOrigin !== 'generated' ? activity.coverUrl : null,
    imageAlt: title,
  }
}
