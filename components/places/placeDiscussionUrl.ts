/**
 * Открытое обсуждение места в адресе каталога: `/places?...&discussion=<pointId>` (#3706).
 *
 * Гость нажимает «Войти, чтобы оставить комментарий» — панель закрывается и
 * уходит на вход. Чтобы и браузерная «Назад», и возврат после входа снова
 * открыли то же обсуждение, номер точки записывается в текущую запись истории
 * (общий `replaceWebUrlQuery`, без новой записи) и в адрес возврата `redirect`.
 * Закрытие панели человеком ключ убирает.
 */
export const PLACE_DISCUSSION_PARAM = 'discussion'

export function readPlaceDiscussionParam(value: unknown): number | null {
  const raw = Array.isArray(value) ? value[0] : value
  if (typeof raw !== 'string' || !/^\d+$/.test(raw)) return null
  const id = Number(raw)
  return Number.isSafeInteger(id) && id > 0 ? id : null
}

/** Адрес возврата со своим ключом обсуждения; остальные параметры и якорь сохраняются. */
export function withPlaceDiscussionParam(path: string, pointId: number): string {
  const hashIndex = path.indexOf('#')
  const hash = hashIndex >= 0 ? path.slice(hashIndex) : ''
  const beforeHash = hashIndex >= 0 ? path.slice(0, hashIndex) : path
  const queryIndex = beforeHash.indexOf('?')
  const pathname = queryIndex >= 0 ? beforeHash.slice(0, queryIndex) : beforeHash
  const query = new URLSearchParams(queryIndex >= 0 ? beforeHash.slice(queryIndex + 1) : '')
  query.set(PLACE_DISCUSSION_PARAM, String(pointId))
  return `${pathname}?${query.toString()}${hash}`
}
