import type { Travel } from '@/types/types'

const ARTICLE_URL = 'https://metravel.by/travels/tatry'

const official = (label: string, path: string) => ({
  basis: 'official', as_of: '2026-12-21', source_label: label, source_url: `https://www.tanap.sk/${path}`, note: 'Цитата источника.',
})
const unknown = (note: string) => ({ basis: 'unknown', as_of: null, source_label: null, source_url: null, note })

/** Ответ API по контракту `access_decision_v1` бэкенда (#4414). */
export const accessDecisionPayload = () => ({
  schema_version: 1,
  id: 'travel-1000-point-16977-v1',
  scope: 'Пешком от Старого Смоковца до хаты.',
  start: {
    point_id: 16977,
    display_name: 'Старый Смоковец: станция',
    evidence: { basis: 'personal', as_of: null, source_label: 'Наша поездка', source_url: ARTICLE_URL, note: 'Начало маршрута.' },
  },
  arrival: { mode: 'rail', claim: 'Электричкой до станции.', evidence: official('TEŽ', 'tez') },
  visit: { date: '2026-08', precision: 'month', scope_note: 'Собака оставалась в апартаментах.', source_url: ARTICLE_URL },
  rules: [
    { kind: 'ticket', scope: 'Вход в парк', state: 'unknown', claim: null, evidence: unknown('Сведений о плате нет.') },
    { kind: 'season', scope: 'Переходы выше хаты', state: 'closed', claim: 'Закрыты до 31 мая.', evidence: official('Сезонные закрытия', 'uzavera.pdf') },
    { kind: 'dog', scope: 'Ночёвка в хате', state: 'unknown', claim: null, evidence: unknown('Правил на сайте нет.') },
    { kind: 'dog', scope: 'Тропа 2907', state: 'closed', claim: 'С животными нельзя.', evidence: official('Перечень троп', 'zvierata.pdf') },
    { kind: 'access', scope: 'Тропы парка', state: 'restricted', claim: 'Только в светлое время.', evidence: official('Пешая туристика', 'pesia-turistika/') },
  ],
})

export const accessDecisionTravel = (payload: unknown = accessDecisionPayload()) => ({
  id: 1000,
  slug: 'tatry',
  name: 'Татры',
  content_locale: 'ru',
  travelAddress: [
    { id: 16976, coord: '49.1,20.1' },
    { id: '16977', coord: '49.13,20.22' },
  ],
  access_decision_v1: payload,
}) as unknown as Travel
