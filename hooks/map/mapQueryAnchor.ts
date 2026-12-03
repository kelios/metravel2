import type { DepartureOrigin } from '@/utils/departureOrigin';

import type { Coordinates, CoordinatesSource } from './useMapCoordinates';

/**
 * #3567: откуда карта считает радиус. `origin` — город отправления, который
 * человек выбрал сам («Откуда: Краков»), а не текстовый поиск по месту.
 */
export type MapAnchorSource = CoordinatesSource | 'origin';

export type MapQueryAnchor = {
  coordinates: Coordinates | null;
  source: MapAnchorSource;
  /** Подпись города отправления; есть только у `source === 'origin'`. */
  originName?: string;
};

/**
 * Центр радиус-запроса, по убыванию приоритета:
 * 1. «Искать в этой области» — самый свежий явный жест (F-49);
 * 2. координаты из ссылки (`lat`/`lng`, переход с /places «На карте»);
 * 3. выбранный город отправления (адрес `from*` или сохранённый выбор);
 * 4. стабильный якорь `useMapCoordinates`: геопозиция, кэш, дефолтный центр.
 *
 * Явный выбор города важнее геопозиции: живу в Минске, а еду из Кракова.
 */
export function resolveMapQueryAnchor({
  searchAreaCenter,
  urlCoordinates,
  departureOrigin,
  coordinates,
  coordinatesSource,
}: {
  searchAreaCenter: Coordinates | null;
  urlCoordinates: Coordinates | null;
  departureOrigin: DepartureOrigin | null;
  coordinates: Coordinates | null;
  coordinatesSource: CoordinatesSource;
}): MapQueryAnchor {
  const manualCenter = searchAreaCenter ?? urlCoordinates;
  if (manualCenter) return { coordinates: manualCenter, source: 'manual' };
  if (departureOrigin) {
    return {
      coordinates: { latitude: departureOrigin.lat, longitude: departureOrigin.lng },
      source: 'origin',
      originName: departureOrigin.name,
    };
  }
  return { coordinates, source: coordinatesSource };
}
