import {
  validateImageFile,
  validatePassword,
} from '@/utils/aiValidation';

describe('src/utils/validation', () => {
  describe('validateImageFile', () => {
    const makeFile = (size: number, type?: string) => ({ size, type } as File);

    it('returns error when file is not provided', () => {
      // @ts-expect-error intentional invalid type
      expect(validateImageFile(undefined)).toEqual({ valid: false, error: 'Файл не выбран' });
    });

    it('rejects files larger than 10MB', () => {
      const bigSize = 10 * 1024 * 1024 + 1;
      const file = makeFile(bigSize, 'image/jpeg');
      const result = validateImageFile(file);
      expect(result.valid).toBe(false);
      expect(result.error).toContain('Размер файла превышает');
    });

    it('rejects empty files', () => {
      const file = makeFile(0, 'image/png');
      expect(validateImageFile(file)).toEqual({ valid: false, error: 'Файл пустой' });
    });

    it('rejects unsupported mime types', () => {
      const file = makeFile(1024, 'application/pdf');
      const result = validateImageFile(file);
      expect(result.valid).toBe(false);
      expect(result.error).toContain('Неподдерживаемый формат файла');
    });

    it('accepts supported image types within size limits', () => {
      const types = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'image/gif', 'image/heic', 'image/heif'];
      for (const type of types) {
        const file = makeFile(1024, type);
        expect(validateImageFile(file)).toEqual({ valid: true });
      }
    });
  });

  describe('validatePassword', () => {
    it('rejects empty or non-string passwords', () => {
      expect(validatePassword('')).toEqual({ valid: false, error: 'Пароль не может быть пустым' });
      // @ts-expect-error intentional invalid type
      expect(validatePassword(undefined)).toEqual({ valid: false, error: 'Пароль не может быть пустым' });
      // @ts-expect-error intentional invalid type
      expect(validatePassword(null)).toEqual({ valid: false, error: 'Пароль не может быть пустым' });
    });

    it('rejects whitespace-only passwords', () => {
      expect(validatePassword('   ')).toEqual({ valid: false, error: 'Пароль не может быть пустым' });
    });

    it('rejects too short passwords', () => {
      const result = validatePassword('Aa1');
      expect(result).toEqual({
        valid: false,
        error: 'Пароль должен содержать минимум 8 символов',
      });
    });

    it('rejects too long passwords', () => {
      const long = 'A'.repeat(129) + 'a1';
      const result = validatePassword(long);
      expect(result).toEqual({
        valid: false,
        error: 'Пароль слишком длинный (максимум 128 символов)',
      });
    });

    it('requires lowercase, uppercase and digit', () => {
      expect(validatePassword('AAAAAAAA')).toEqual({
        valid: false,
        error: 'Пароль должен содержать хотя бы одну строчную букву',
      });
      expect(validatePassword('aaaaaaaa')).toEqual({
        valid: false,
        error: 'Пароль должен содержать хотя бы одну заглавную букву',
      });
      expect(validatePassword('Aaaaaaaa')).toEqual({
        valid: false,
        error: 'Пароль должен содержать хотя бы одну цифру',
      });
    });

    it('accepts strong passwords', () => {
      expect(validatePassword('Aa123456')).toEqual({ valid: true });
      expect(validatePassword('СложныйПароль123')).toEqual({ valid: true });
    });
  });
});
