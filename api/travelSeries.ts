import { apiClient } from '@/api/client'
import type { ReportReasonKey } from '@/api/userSafety'
import { REPORT_REASON_KEYS } from '@/utils/reportReasonLabel'
import { ApiError } from '@/api/clientErrors'
import { expectedOwnerHeaders } from '@/api/expectedOwnerRequest'
import { buildTravelPath } from '@/utils/routePaths'

export const SERIES_MEMBER_LIMIT = 32
export const SERIES_OWNER_LIMIT = 50
export const SERIES_PAGE_SIZE = 20
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
const SLUG = /^[a-z0-9-]+$/
const COVER = /^\/travel-image\/([1-9][0-9]*)\/conversions\/[0-9a-f]{32}\.(jpg|jpeg|png|webp|avif|heic|heif)$/i
const positive = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value > 0
const uuid = (value: unknown): value is string => typeof value === 'string' && UUID.test(value)
const text = (value: unknown, limit: number): value is string => typeof value === 'string' && value.trim().length > 0 && value.length <= limit
const shape = (value: unknown, keys: readonly string[]): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value) && Object.keys(value).length === keys.length &&
  keys.every(key => Object.prototype.hasOwnProperty.call(value, key))
const invalid = () => { throw new Error('Invalid travel series response') }
export const seriesAbort = () => Object.assign(new Error('Travel series scope changed'), { name: 'AbortError' })
export const validSeriesId = uuid
export const validSeriesTravelId = positive
export const isDefinitiveSeriesError = (error:unknown) => error instanceof ApiError && [401,403,409].includes(error.status)
const canonicalTitle=(title:string)=>title.normalize('NFC').trim().replace(/\s+/gu,' ')
export function isSeriesCoverForTravel(path: string, id: number): boolean {
  const match = COVER.exec(path)
  return !!match && Number(match[1]) === id
}

export type SeriesMember = { id: number; title: string; slug: string; url: string; previous_id: number | null; next_id: number | null }
export type PublicTravelSeries = { id: string; author_id: number; title: string; cover_url: string | null; members: SeriesMember[] }
export type PrivateTravelSeries = { id: string; title: string; version: number; published: boolean; travel_ids: number[]; cover_travel_id: number | null }
export type SeriesDraft = Pick<PrivateTravelSeries, 'title' | 'travel_ids' | 'cover_travel_id'>
export type SeriesDiscovery = { kind: 'author' | 'travel'; id: number }
export type SeriesPage = { results: PublicTravelSeries[]; next_after: string | null }
export type SeriesScope = { owner: string | null; isCurrent: () => boolean }

const uniqueIds = (value: unknown): value is number[] => Array.isArray(value) && value.length <= SERIES_MEMBER_LIMIT && value.every(positive) && new Set(value).size === value.length
const nullableId = (value: unknown): value is number | null => value === null || positive(value)

export function decodePrivateSeries(value: unknown): PrivateTravelSeries {
  if (!shape(value, ['id','title','version','published','travel_ids','cover_travel_id']) || !uuid(value.id) || !text(value.title,120) ||
      !positive(value.version) || typeof value.published !== 'boolean' || !uniqueIds(value.travel_ids) || !nullableId(value.cover_travel_id) ||
      (value.cover_travel_id !== null && !value.travel_ids.includes(value.cover_travel_id))) return invalid()
  return { id: value.id, title: value.title, version: value.version, published: value.published,
    travel_ids: [...value.travel_ids], cover_travel_id: value.cover_travel_id }
}

export function decodePrivateSeriesList(value: unknown): PrivateTravelSeries[] {
  if (!Array.isArray(value) || value.length > SERIES_OWNER_LIMIT) return invalid()
  const rows = value.map(decodePrivateSeries)
  if (new Set(rows.map(row=>row.id)).size !== rows.length) return invalid()
  return rows
}

export function decodePublicSeries(value: unknown): PublicTravelSeries {
  if (!shape(value, ['id','author_id','title','cover_url','members']) || !uuid(value.id) || !positive(value.author_id) ||
      !text(value.title,120) || !Array.isArray(value.members) || !value.members.length || value.members.length > SERIES_MEMBER_LIMIT) return invalid()
  const members: SeriesMember[] = value.members.map(raw => {
    if (!shape(raw,['id','title','slug','url','previous_id','next_id']) || !positive(raw.id) || !text(raw.title,255) ||
        typeof raw.slug !== 'string' || raw.slug.length > 255 || !SLUG.test(raw.slug) || /^[0-9]+$/.test(raw.slug) ||
        typeof raw.url !== 'string' || raw.url !== buildTravelPath(raw.slug) || !nullableId(raw.previous_id) || !nullableId(raw.next_id)) return invalid()
    return { id:raw.id,title:raw.title,slug:raw.slug,url:raw.url,previous_id:raw.previous_id,next_id:raw.next_id }
  })
  if (new Set(members.map(member=>member.id)).size !== members.length || members.some((member,index)=>
    member.previous_id !== (members[index-1]?.id ?? null) || member.next_id !== (members[index+1]?.id ?? null))) return invalid()
  if (value.cover_url !== null && (typeof value.cover_url !== 'string' || !members.some(member=>isSeriesCoverForTravel(value.cover_url as string,member.id)))) return invalid()
  return {id:value.id,author_id:value.author_id,title:value.title,cover_url:value.cover_url as string|null,members}
}

export function decodeSeriesPage(value: unknown, discovery: SeriesDiscovery, after: string|null): SeriesPage {
  if (!shape(value,['results','next_after']) || !Array.isArray(value.results) || value.results.length > SERIES_PAGE_SIZE ||
      (value.next_after !== null && !uuid(value.next_after))) return invalid()
  const results = value.results.map(decodePublicSeries)
  if (results.some((series,index) => (index ? results[index-1].id >= series.id : after !== null && after >= series.id) ||
    (discovery.kind === 'author' ? series.author_id !== discovery.id : !series.members.some(member=>member.id === discovery.id)))) return invalid()
  if (value.next_after !== null && (results.length !== SERIES_PAGE_SIZE || results[results.length-1]?.id !== value.next_after)) return invalid()
  return {results,next_after:value.next_after}
}

async function request(scope: SeriesScope, endpoint: string, method: 'GET'|'POST'|'PUT', signal: AbortSignal, body?: unknown): Promise<unknown> {
  const beforeFetch = () => { if (signal.aborted || !scope.isCurrent()) throw seriesAbort() }
  beforeFetch()
  const options = scope.owner ? {headers:expectedOwnerHeaders(scope.owner),scopedMutation:true as const} : {skipAuth:true}
  if (!scope.owner && (method !== 'GET' || endpoint.startsWith('/my-travel-series/'))) throw seriesAbort()
  const result = await apiClient.request<unknown>(endpoint, {method,signal,beforeFetch,...options,...(body===undefined?{}:{body:JSON.stringify(body)})})
  beforeFetch()
  return result
}

export async function fetchPublicTravelSeries(discovery: SeriesDiscovery,after:string|null,scope:SeriesScope,signal:AbortSignal):Promise<SeriesPage> {
  if (!positive(discovery.id) || (discovery.kind !== 'author' && discovery.kind !== 'travel') || (after!==null && !uuid(after))) return invalid()
  const query = new URLSearchParams({[discovery.kind === 'author' ? 'author_id' : 'travel_id']:String(discovery.id)})
  if (after) query.set('after',after)
  return decodeSeriesPage(await request(scope,`/travel-series/?${query.toString()}`,'GET',signal),discovery,after)
}

export async function fetchMyTravelSeries(scope:SeriesScope,signal:AbortSignal) {
  return decodePrivateSeriesList(await request(scope,'/my-travel-series/','GET',signal))
}

export type SeriesCommand = {kind:'create';draft:SeriesDraft} | {kind:'replace';id:string;version:number;draft:SeriesDraft} |
  {kind:'publish'|'withdraw';id:string;version:number}

export async function sendSeriesCommand(command:SeriesCommand,scope:SeriesScope,signal:AbortSignal):Promise<PrivateTravelSeries> {
  if (!scope.owner) throw seriesAbort()
  if (command.kind !== 'create' && (!uuid(command.id) || !positive(command.version))) return invalid()
  let response:unknown
  if(command.kind === 'create' || command.kind === 'replace') {
    const draft=command.draft
    if (!text(draft.title,120) || !uniqueIds(draft.travel_ids) || !nullableId(draft.cover_travel_id) ||
        (draft.cover_travel_id!==null && !draft.travel_ids.includes(draft.cover_travel_id))) return invalid()
    const payload={title:canonicalTitle(draft.title),travel_ids:[...draft.travel_ids],cover_travel_id:draft.cover_travel_id}
    response=command.kind==='create'
      ? await request(scope,'/my-travel-series/','POST',signal,payload)
      : await request(scope,`/my-travel-series/${command.id}/`,'PUT',signal,{...payload,version:command.version})
  } else {
    response=await request(scope,`/my-travel-series/${command.id}/${command.kind}/`,'POST',signal,{version:command.version})
  }
  const series=decodePrivateSeries(response)
  if (command.kind==='create' ? series.version!==1 || series.published : series.id!==command.id || series.version!==command.version+1 || series.published!==(command.kind==='publish')) return invalid()
  if ((command.kind==='create'||command.kind==='replace') && (series.title!==canonicalTitle(command.draft.title) ||
      series.cover_travel_id!==command.draft.cover_travel_id || series.travel_ids.length!==command.draft.travel_ids.length ||
      series.travel_ids.some((id,index)=>id!==command.draft.travel_ids[index]))) return invalid()
  return series
}

/** A series is UUID-addressed; the backend's internal numeric report identity
 * is not a content reference and never enters the client command. */
export async function reportTravelSeries(id:string,reason:ReportReasonKey,comment:string,scope:SeriesScope,signal:AbortSignal):Promise<void> {
  if (!scope.owner) throw seriesAbort()
  if (!uuid(id) || !REPORT_REASON_KEYS.includes(reason) || typeof comment !== 'string' || comment.length > 1000) return invalid()
  const response=await request(scope,`/travel-series/${id}/report/`,'POST',signal,{reason,...(comment.trim()?{comment:comment.trim()}:{})})
  if (!shape(response,['id','due_at']) || !positive(response.id) || typeof response.due_at!=='string' ||
      !Number.isFinite(Date.parse(response.due_at))) return invalid()
}
