import { useMemo } from 'react';

/**
 * Позиция человека для маркера «вы здесь» native-карты. `null`, когда координаты
 * невалидны: синяя точка тогда не рисуется. Ссылка стабильна между равными позициями.
 */
export const useUserLatLng = (
  location: { latitude: number; longitude: number } | null | undefined,
): { lat: number; lng: number } | null => {
  const lat = location?.latitude;
  const lng = location?.longitude;
  return useMemo(() => {
    if (lat == null || lng == null || !Number.isFinite(lat) || !Number.isFinite(lng)) return null;
    if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
    return { lat, lng };
  }, [lat, lng]);
};
