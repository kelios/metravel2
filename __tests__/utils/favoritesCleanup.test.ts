import { isValidFavoriteId } from '@/utils/favoritesCleanup';

describe('favoritesCleanup', () => {
  describe('isValidFavoriteId', () => {
    it('should return true for valid IDs', () => {
      expect(isValidFavoriteId(1)).toBe(true);
      expect(isValidFavoriteId(123)).toBe(true);
      expect(isValidFavoriteId('456')).toBe(true);
      expect(isValidFavoriteId('travel-123')).toBe(true);
      expect(isValidFavoriteId('article-abc')).toBe(true);
    });

    it('should return false for HTTP error codes', () => {
      expect(isValidFavoriteId(400)).toBe(false);
      expect(isValidFavoriteId(401)).toBe(false);
      expect(isValidFavoriteId(403)).toBe(false);
      expect(isValidFavoriteId(404)).toBe(false);
      expect(isValidFavoriteId(500)).toBe(false);
      expect(isValidFavoriteId(503)).toBe(false);
      expect(isValidFavoriteId('503')).toBe(false);
      expect(isValidFavoriteId('404')).toBe(false);
    });

    it('should handle edge cases', () => {
      expect(isValidFavoriteId(399)).toBe(true); // Just below error codes
      expect(isValidFavoriteId(600)).toBe(true); // Just above error codes
      expect(isValidFavoriteId(0)).toBe(true);
      expect(isValidFavoriteId(-1)).toBe(true);
    });
  });
});
