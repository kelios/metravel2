/**
 * Unified coordinate system for the entire application
 * 
 * Convention: Always use LatLng object internally
 * - lat: latitude (north-south, -90 to 90)
 * - lng: longitude (east-west, -180 to 180)
 */

export interface LatLng {
  lat: number;
  lng: number;
}

/**
 * Tuple format [lat, lng] used by Leaflet
 */
export type LatLngTuple = [lat: number, lng: number];

/**
 * Bounds for a rectangular area
 */
export interface LatLngBounds {
  north: number;
  south: number;
  east: number;
  west: number;
}

/**
 * Point with optional metadata
 */
export interface GeoPoint extends LatLng {
  id?: string;
  address?: string;
  timestamp?: number;
}

/**
 * Standard coordinate format (React Native friendly)
 * Used in: location services, user position, travel data
 */
export interface Coordinates {
  latitude: number;
  longitude: number;
  zoom?: number;
}

/**
 * Tuple format for route points (ORS API)
 * Used in: OpenRouteService API, route building
 */
export type LngLatTuple = [number, number]; // [lng, lat]

/**
 * Extended coordinates with zoom level
 * Used in: map initialization, saved map state
 */
export interface CoordinatesWithZoom extends Coordinates {
  zoom: number;
}

/**
 * Coordinate validation constants
 */
export const COORDINATE_LIMITS = {
  MIN_LATITUDE: -90,
  MAX_LATITUDE: 90,
  MIN_LONGITUDE: -180,
  MAX_LONGITUDE: 180,
  MIN_ZOOM: 0,
  MAX_ZOOM: 19,
} as const;
