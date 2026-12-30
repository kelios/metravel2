import {
  isValidCoordinate,
  isValidLatLng,
} from '@/utils/coordinateValidator';

describe('coordinateValidator', () => {
  describe('isValidCoordinate', () => {
    it('returns true for valid coordinates', () => {
      expect(isValidCoordinate(53.9, 27.56)).toBe(true);
      expect(isValidCoordinate(0, 0)).toBe(true);
      expect(isValidCoordinate(-90, -180)).toBe(true);
      expect(isValidCoordinate(90, 180)).toBe(true);
    });

    it('returns false for invalid latitude', () => {
      expect(isValidCoordinate(-91, 27.56)).toBe(false);
      expect(isValidCoordinate(91, 27.56)).toBe(false);
      expect(isValidCoordinate(NaN, 27.56)).toBe(false);
      expect(isValidCoordinate(Infinity, 27.56)).toBe(false);
    });

    it('returns false for invalid longitude', () => {
      expect(isValidCoordinate(53.9, -181)).toBe(false);
      expect(isValidCoordinate(53.9, 181)).toBe(false);
      expect(isValidCoordinate(53.9, NaN)).toBe(false);
      expect(isValidCoordinate(53.9, Infinity)).toBe(false);
    });
  });

  describe('isValidLatLng', () => {
    it('returns true for valid LatLng object', () => {
      expect(isValidLatLng({ lat: 53.9, lng: 27.56 })).toBe(true);
    });

    it('returns false for null or undefined', () => {
      expect(isValidLatLng(null)).toBe(false);
      expect(isValidLatLng(undefined)).toBe(false);
    });

    it('returns false for invalid coordinates', () => {
      expect(isValidLatLng({ lat: 91, lng: 27.56 })).toBe(false);
      expect(isValidLatLng({ lat: 53.9, lng: 181 })).toBe(false);
    });
  });
});
