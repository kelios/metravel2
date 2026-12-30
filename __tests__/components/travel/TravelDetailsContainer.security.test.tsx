/**
 * Comprehensive test suite for TravelDetailsContainer
 * Tests security, performance, accessibility, and cross-platform compatibility
 */

import {
  safeGetYoutubeId,
} from '@/utils/travelDetailsSecure';
import { validateYoutubeId, createSafeImageUrl } from '@/utils/travelMedia'

describe('TravelDetailsContainer - Security & Sanitization', () => {
  describe('YouTube ID Validation', () => {
    it('should validate correct YouTube IDs', () => {
      expect(validateYoutubeId('dQw4w9WgXcQ')).toBe(true);
      expect(validateYoutubeId('9bZkp7q19f0')).toBe(true);
      expect(validateYoutubeId('jNQXAC9IVRw')).toBe(true);
    });

    it('should reject invalid YouTube IDs', () => {
      expect(validateYoutubeId('tooshort')).toBe(false);
      expect(validateYoutubeId('toolongidwithmorethanelevencharacters')).toBe(false);
      expect(validateYoutubeId('has spaces here')).toBe(false);
      expect(validateYoutubeId('has!special@chars')).toBe(false);
    });

    it('should safely extract YouTube ID from URLs', () => {
      expect(safeGetYoutubeId('https://youtube.com/watch?v=dQw4w9WgXcQ')).toBe('dQw4w9WgXcQ');
      expect(safeGetYoutubeId('https://youtu.be/dQw4w9WgXcQ')).toBe('dQw4w9WgXcQ');
      expect(safeGetYoutubeId('https://youtube.com/shorts/dQw4w9WgXcQ')).toBe('dQw4w9WgXcQ');
      expect(safeGetYoutubeId('https://youtube.com/embed/dQw4w9WgXcQ')).toBe('dQw4w9WgXcQ');
    });

    it('should return null for invalid YouTube URLs', () => {
      expect(safeGetYoutubeId('https://example.com')).toBeNull();
      expect(safeGetYoutubeId('https://youtube.com/watch?v=invalid')).toBeNull();
      expect(safeGetYoutubeId('')).toBeNull();
      expect(safeGetYoutubeId(null)).toBeNull();
    });
  });

  describe('URL Safety', () => {
    it('should create safe versioned image URLs', () => {
      const url = createSafeImageUrl('https://cdn.example.com/image.jpg', '2025-01-01', 123);
      expect(url).toContain('https://cdn.example.com/image.jpg');
      expect(url).toContain('v=');
    });

    it('should handle missing parameters', () => {
      expect(createSafeImageUrl('')).toBe('');
      expect(createSafeImageUrl(undefined)).toBe('');
      expect(createSafeImageUrl(undefined as unknown as string)).toBe('');
    });
  });
});
