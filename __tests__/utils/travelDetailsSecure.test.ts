/**
 * Security tests for travelDetailsSecure utilities
 * Tests cover XSS prevention, URL validation, and data sanitization
 */

import {
  safeGetYoutubeId,
} from '@/utils/travelDetailsSecure';
import { validateYoutubeId, createSafeImageUrl } from '@/utils/travelMedia'

describe('travelDetailsSecure', () => {
  describe('validateYoutubeId', () => {
    it('should accept valid YouTube ID', () => {
      expect(validateYoutubeId('dQw4w9WgXcQ')).toBe(true);
      expect(validateYoutubeId('9bZkp7q19f0')).toBe(true);
    });

    it('should reject non-11-char IDs', () => {
      expect(validateYoutubeId('short')).toBe(false);
      expect(validateYoutubeId('thisistoolongforaid')).toBe(false);
      expect(validateYoutubeId('')).toBe(false);
    });

    it('should reject IDs with invalid characters', () => {
      expect(validateYoutubeId('dQw4w9WgXc!')).toBe(false);
      expect(validateYoutubeId('dQw4w9WgXc@')).toBe(false);
      expect(validateYoutubeId('dQw4w9Wg\x00cQ')).toBe(false);
    });

    it('should reject IDs with consecutive special characters', () => {
      expect(validateYoutubeId('dQw4w9Wg--Q')).toBe(false);
      expect(validateYoutubeId('dQw4w9Wg__Q')).toBe(false);
      expect(validateYoutubeId('dQw4w9W-_cQ')).toBe(false);
    });
  });

  describe('safeGetYoutubeId', () => {
    it('should extract ID from youtube.com URL', () => {
      expect(safeGetYoutubeId('https://www.youtube.com/watch?v=dQw4w9WgXcQ'))
        .toBe('dQw4w9WgXcQ');
      expect(safeGetYoutubeId('https://youtube.com/watch?v=dQw4w9WgXcQ&t=10'))
        .toBe('dQw4w9WgXcQ');
    });

    it('should extract ID from youtu.be short URL', () => {
      expect(safeGetYoutubeId('https://youtu.be/dQw4w9WgXcQ'))
        .toBe('dQw4w9WgXcQ');
    });

    it('should extract ID from embed URL', () => {
      expect(safeGetYoutubeId('https://www.youtube.com/embed/dQw4w9WgXcQ'))
        .toBe('dQw4w9WgXcQ');
    });

    it('should extract ID from shorts URL', () => {
      expect(safeGetYoutubeId('https://www.youtube.com/shorts/dQw4w9WgXcQ'))
        .toBe('dQw4w9WgXcQ');
    });

    it('should return null for invalid URLs', () => {
      expect(safeGetYoutubeId('https://example.com')).toBe(null);
      expect(safeGetYoutubeId('not a url')).toBe(null);
    });

    it('should return null for malformed YouTube IDs', () => {
      expect(safeGetYoutubeId('https://www.youtube.com/watch?v=tooshort'))
        .toBe(null);
      expect(safeGetYoutubeId('https://www.youtube.com/watch?v=has!invalid@chars'))
        .toBe(null);
    });

    it('should return null for null/undefined input', () => {
      expect(safeGetYoutubeId(null)).toBe(null);
      expect(safeGetYoutubeId(undefined)).toBe(null);
    });

    it('should return null for very long URLs', () => {
      const longUrl = 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' + 'x'.repeat(2000);
      expect(safeGetYoutubeId(longUrl)).toBe(null);
    });

    it('should sanitize control characters from URL', () => {
      // Control character in the query string parameter value should be removed
      const urlWithControlChars = 'https://www.youtube.com/watch?v=dQw4w9WgXcQ\x00';
      expect(safeGetYoutubeId(urlWithControlChars)).toBe('dQw4w9WgXcQ');
    });
  });

  describe('createSafeImageUrl', () => {
    it('should return empty string for missing URL', () => {
      expect(createSafeImageUrl(undefined)).toBe('');
      expect(createSafeImageUrl(null as any)).toBe('');
      expect(createSafeImageUrl('')).toBe('');
    });

    it('should convert http to https', () => {
      const result = createSafeImageUrl('http://example.com/image.jpg');
      expect(result).toContain('https://');
      expect(result).not.toContain('http://example.com');
    });

    it('should reject path traversal attempts', () => {
      expect(createSafeImageUrl('https://example.com/../../../etc/passwd'))
        .toBe('');
      expect(createSafeImageUrl('https://example.com//..\\image.jpg'))
        .toBe('');
    });

    it('should add version parameter if provided', () => {
      const result = createSafeImageUrl(
        'https://example.com/image.jpg',
        '2025-12-29T10:00:00Z',
        123
      );
      expect(result).toContain('v=');
    });

    it('should only allow http/https protocols', () => {
      expect(createSafeImageUrl('ftp://example.com/image.jpg')).toBe('');
      expect(createSafeImageUrl('javascript:alert(1)')).toBe('');
      expect(createSafeImageUrl('data:image/jpeg,base64')).toBe('data:image/jpeg,base64');
      expect(createSafeImageUrl('blob:https://metravel.by/123')).toBe('blob:https://metravel.by/123');
    });

    it('should handle invalid URLs gracefully', () => {
      expect(createSafeImageUrl('not a valid url')).toBe('');
      expect(createSafeImageUrl('ht!tp://invalid')).toBe('');
    });
  });

  describe('XSS Prevention Integration', () => {

    it('should prevent DOM-based XSS via URL', () => {
      const xssUrl = 'javascript:alert("xss")';
      const result = createSafeImageUrl(xssUrl);
      expect(result).toBe('');
    });

    it('should prevent path traversal attacks', () => {
      const traversal = 'https://example.com/../../../../etc/passwd';
      const result = createSafeImageUrl(traversal);
      expect(result).toBe('');
    });
  });
});
