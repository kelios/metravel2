/**
 * Coordinate utilities - validation, normalization, conversion
 * @module utils/coordinates
 */

import { LatLng, COORDINATE_LIMITS } from '@/types/coordinates';

/**
 * Validate if latitude value is within valid range
 */
export function isValidLatitude(lat: number): boolean {
  return (
    Number.isFinite(lat) &&
    lat >= COORDINATE_LIMITS.MIN_LATITUDE &&
    lat <= COORDINATE_LIMITS.MAX_LATITUDE
  );
}

/**
 * Validate if longitude value is within valid range
 */
export function isValidLongitude(lng: number): boolean {
  return (
    Number.isFinite(lng) &&
    lng >= COORDINATE_LIMITS.MIN_LONGITUDE &&
    lng <= COORDINATE_LIMITS.MAX_LONGITUDE
  );
}

/**
 * Validate if coordinate pair is valid
 */
export function isValidCoordinate(lat: number, lng: number): boolean {
  return isValidLatitude(lat) && isValidLongitude(lng);
}

/**
 * Parse coordinate string to LatLng
 * Supports formats:
 * - "lat,lng" (e.g., "53.9,27.5")
 * - "lat, lng" (with space)
 * - "lat;lng" (semicolon separator)
 */
export function parseCoordinateString(str: string): LatLng | null {
  if (!str) return null;

  const cleaned = str.trim().replace(/\s+/g, '').replace(/;/g, ',');
  const parts = cleaned.split(',');

  if (parts.length !== 2) return null;

  const lat = parseFloat(parts[0]);
  const lng = parseFloat(parts[1]);

  if (!isValidCoordinate(lat, lng)) return null;

  return { lat, lng };
}
