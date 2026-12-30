import {
  sanitizeInput,
} from '@/utils/security';

describe('security utils', () => {

  describe('sanitizeInput', () => {
    it('returns empty string for empty or non-string input', () => {
      expect(sanitizeInput('')).toBe('');
      // @ts-expect-error intentional invalid type
      expect(sanitizeInput(undefined)).toBe('');
      // @ts-expect-error intentional invalid type
      expect(sanitizeInput(null)).toBe('');
    });

    it('removes dangerous patterns but keeps normal content', () => {
      const input = 'Hello <script>alert(1)</script> world javascript: onload=1 <iframe>bad</iframe> <object>obj</object> <embed />';
      const result = sanitizeInput(input);

      expect(result).not.toContain('<script');
      expect(result).not.toContain('javascript:');
      expect(result).not.toContain('onload=');
      expect(result).not.toContain('<iframe');
      expect(result).not.toContain('<object');
      expect(result).not.toContain('<embed');
      expect(result).toContain('Hello');
      expect(result).toContain('world');
    });

    it('trims result', () => {
      const result = sanitizeInput('   safe content   ');
      expect(result).toBe('safe content');
    });
  });
});
