import { normalizeAvatar as profileAdapter } from '@/api/user';
import { normalizeAvatar, normalizeAvatarUrl } from '@/utils/mediaUrl';

describe('auth and profile avatar adapter', () => {
  it.each([null, undefined, '', '   ', ' NULL ', 'Undefined'])('normalizes missing value %p to null', raw => {
    expect(normalizeAvatar(raw)).toBeNull();
    expect(profileAdapter(raw)).toBeNull();
  });

  it.each([' https://example.test/avatar.jpg ', '/uploads/avatar.jpg', 'uploads/avatar.jpg'])('preserves URL normalization for %s', raw => {
    const expected = normalizeAvatarUrl(raw.trim()) || null;
    expect(expected).not.toBeNull();
    expect(normalizeAvatar(raw)).toBe(expected);
    expect(profileAdapter(raw)).toBe(expected);
  });

  it.each([0, false, 42, true, { toString: () => ' /uploads/avatar.jpg ' }])('preserves coercion parity for non-string value %p', raw => {
    const expected = normalizeAvatarUrl(String(raw).trim()) || null;
    expect(normalizeAvatar(raw)).toBe(expected);
    expect(profileAdapter(raw)).toBe(expected);
  });

  it('exports the same leaf adapter rather than another implementation', () => {
    expect(profileAdapter).toBe(normalizeAvatar);
  });
});
