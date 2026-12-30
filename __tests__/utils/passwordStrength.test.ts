// __tests__/utils/passwordStrength.test.ts
import {
  checkPasswordStrength,
} from '@/utils/passwordStrength';

describe('passwordStrength', () => {
  describe('checkPasswordStrength', () => {
    it('should return score 0 for empty password', () => {
      const result = checkPasswordStrength('');
      expect(result.score).toBe(0);
      expect(result.isValid).toBe(false);
    });

    it('should return low score for short password', () => {
      const result = checkPasswordStrength('abc');
      expect(result.score).toBeLessThan(3);
      expect(result.isValid).toBe(false);
    });

    it('should return medium score for decent password', () => {
      const result = checkPasswordStrength('Password123');
      expect(result.score).toBeGreaterThanOrEqual(3);
    });

    it('should return high score for strong password', () => {
      const result = checkPasswordStrength('MyP@ssw0rd!2023');
      expect(result.score).toBe(4);
      expect(result.isValid).toBe(true);
    });

    it('should give feedback for missing requirements', () => {
      const result = checkPasswordStrength('password');
      expect(result.feedback.length).toBeGreaterThan(0);
      expect(result.feedback).toContain('Добавьте заглавные буквы');
      expect(result.feedback).toContain('Добавьте цифры');
    });

    it('should validate password with all requirements', () => {
      const result = checkPasswordStrength('Password123!');
      expect(result.isValid).toBe(true);
      expect(result.score).toBeGreaterThanOrEqual(3);
    });
  });
});
