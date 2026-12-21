const BASE = 'https://nominatim.openstreetmap.org';

// #4449: прямого поиска (`/search`) здесь нет и быть не должно. Правила OSMF
// запрещают клиентское автодополнение на публичном экземпляре; поиск по вводу
// идёт через свой шлюз `api/addressSearch.ts` (`POST /api/routing/address-search/`).
// Обратный геокод по действию пользователя правилами разрешён и остаётся.

export interface NominatimReverseParams {
  lat: number;
  lng: number;
  zoom?: number;
  addressdetails?: 0 | 1;
  acceptLanguage?: string;
  extratags?: 0 | 1;
  namedetails?: 0 | 1;
}

export interface NominatimRequestInit {
  signal?: AbortSignal;
  headers?: HeadersInit;
}

function applyDefaultHeaders(headers?: HeadersInit): HeadersInit {
  return { Accept: 'application/json', ...(headers ?? {}) };
}

export function nominatimReverse(
  params: NominatimReverseParams,
  init: NominatimRequestInit = {},
): Promise<Response> {
  const search = new URLSearchParams({
    format: 'json',
    lat: String(params.lat),
    lon: String(params.lng),
  });
  if (params.zoom != null) search.set('zoom', String(params.zoom));
  if (params.addressdetails != null) search.set('addressdetails', String(params.addressdetails));
  if (params.extratags != null) search.set('extratags', String(params.extratags));
  if (params.namedetails != null) search.set('namedetails', String(params.namedetails));
  if (params.acceptLanguage) search.set('accept-language', params.acceptLanguage);
  return fetch(`${BASE}/reverse?${search.toString()}`, {
    headers: applyDefaultHeaders(init.headers),
    signal: init.signal,
  });
}
