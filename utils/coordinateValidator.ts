/**
 * Утилита для валидации координат
 * Используется во всех компонентах карты для обеспечения безопасности
 */

export interface Coordinates {
  latitude: number;
  longitude: number;
}

export interface LatLng {
  lat: number;
  lng: number;
}

/**
 * Проверяет, являются ли координаты валидными
 */
export const isValidCoordinate = (lat: number, lng: number): boolean => {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
  );
};

/**
 * Проверяет объект LatLng
 */
export const isValidLatLng = (coords: LatLng | null | undefined): coords is LatLng => {
  if (!coords) return false;
  return isValidCoordinate(coords.lat, coords.lng);
};
