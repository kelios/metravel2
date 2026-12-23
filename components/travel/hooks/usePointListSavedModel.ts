import { useCallback, useMemo } from 'react';

import { useAuthStore } from '@/stores/authStore';
import { useSavedPointsCollection } from '@/hooks/useSavedPointsCollection';
import {
  buildSavedPointCoordIndex,
  findSavedPointInIndex,
} from '@/hooks/map/useSavedPointToggle';
import { parseSavedPointRouteCoord, type SavedPointIdentity } from '@/utils/savedPointReadModel';

/**
 * #839 — карточки точек путешествия должны показывать, сохранена ли точка в
 * «Мои точки». Читаем ту же коллекцию (`userPointsAll`), что и страница «Мои
 * точки» и map-popup, строим координатный индекс ОДИН раз на снапшот и отдаём
 * O(1)-матчер по координатам точки маршрута (у travel-адресов нет user-point id).
 */

export function usePointListSavedModel() {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);

  // Коллекция пинов — общая с map-попапом и экраном «Мои точки» (#3161):
  // все точки владельца одним ответом, координатный матчер видит весь хвост.
  const pointsQuery = useSavedPointsCollection({ enabled: isAuthenticated });

  const points = pointsQuery.data;
  const coordIndex = useMemo(() => buildSavedPointCoordIndex(points), [points]);

  // Запись «Моих точек» на координате точки маршрута — её id нужен ♥ для снятия.
  const findSavedPoint = useCallback(
    (coordStr?: string): SavedPointIdentity | null => {
      if (!isAuthenticated) return null;
      const c = parseSavedPointRouteCoord(coordStr);
      if (!c) return null;
      return findSavedPointInIndex(coordIndex, c.lat, c.lon);
    },
    [coordIndex, isAuthenticated],
  );

  const isPointSaved = useCallback(
    (coordStr?: string): boolean => findSavedPoint(coordStr) !== null,
    [findSavedPoint],
  );

  return { findSavedPoint, isPointSaved };
}
