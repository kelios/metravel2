/**
 * Tests for coordinate utilities
 */

import {
  isValidLatitude,
  isValidLongitude,
  isValidCoordinate,
  parseCoordinateString,
} from '@/utils/coordinates';

describe('Coordinate Validation', () => {
  describe('isValidLatitude', () => {
    it('should accept valid latitudes', () => {
      expect(isValidLatitude(0)).toBe(true);
      expect(isValidLatitude(45.5)).toBe(true);
      expect(isValidLatitude(-45.5)).toBe(true);
      expect(isValidLatitude(90)).toBe(true);
      expect(isValidLatitude(-90)).toBe(true);
    });

    it('should reject invalid latitudes', () => {
      expect(isValidLatitude(91)).toBe(false);
      expect(isValidLatitude(-91)).toBe(false);
      expect(isValidLatitude(NaN)).toBe(false);
      expect(isValidLatitude(Infinity)).toBe(false);
      expect(isValidLatitude(-Infinity)).toBe(false);
    });
  });

  describe('isValidLongitude', () => {
    it('should accept valid longitudes', () => {
      expect(isValidLongitude(0)).toBe(true);
      expect(isValidLongitude(45.5)).toBe(true);
      expect(isValidLongitude(-45.5)).toBe(true);
      expect(isValidLongitude(180)).toBe(true);
      expect(isValidLongitude(-180)).toBe(true);
    });

    it('should reject invalid longitudes', () => {
      expect(isValidLongitude(181)).toBe(false);
      expect(isValidLongitude(-181)).toBe(false);
      expect(isValidLongitude(NaN)).toBe(false);
      expect(isValidLongitude(Infinity)).toBe(false);
      expect(isValidLongitude(-Infinity)).toBe(false);
    });
  });

  describe('isValidCoordinate', () => {
    it('should accept valid coordinate pairs', () => {
      expect(isValidCoordinate(53.9, 27.5)).toBe(true);
      expect(isValidCoordinate(0, 0)).toBe(true);
      expect(isValidCoordinate(-45, -90)).toBe(true);
    });

    it('should reject invalid coordinate pairs', () => {
      expect(isValidCoordinate(91, 0)).toBe(false);
      expect(isValidCoordinate(0, 181)).toBe(false);
      expect(isValidCoordinate(NaN, 0)).toBe(false);
      expect(isValidCoordinate(0, NaN)).toBe(false);
    });
  });
});

describe('Coordinate Parsing', () => {
  describe('parseCoordinateString', () => {
    it('should parse comma-separated coordinates', () => {
      const result = parseCoordinateString('53.9,27.5');
      expect(result).toEqual({ lat: 53.9, lng: 27.5 });
    });

    it('should parse coordinates with spaces', () => {
      const result = parseCoordinateString('53.9, 27.5');
      expect(result).toEqual({ lat: 53.9, lng: 27.5 });
    });

    it('should parse semicolon-separated coordinates', () => {
      const result = parseCoordinateString('53.9;27.5');
      expect(result).toEqual({ lat: 53.9, lng: 27.5 });
    });

    it('should return null for invalid strings', () => {
      expect(parseCoordinateString('invalid')).toBeNull();
      expect(parseCoordinateString('53.9')).toBeNull();
      expect(parseCoordinateString('53.9,181')).toBeNull();
      expect(parseCoordinateString('')).toBeNull();
    });

    it('should handle null/undefined', () => {
      expect(parseCoordinateString(null as any)).toBeNull();
      expect(parseCoordinateString(undefined as any)).toBeNull();
    });
  });
});
