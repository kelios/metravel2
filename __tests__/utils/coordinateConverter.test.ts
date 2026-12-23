import { CoordinateConverter } from '@/utils/coordinateConverter';

describe('CoordinateConverter.fromLooseString', () => {
  it('parses comma and semicolon separated strings', () => {
    expect(CoordinateConverter.fromLooseString('50.0619474, 19.9368564')).toEqual({
      lat: 50.0619474,
      lng: 19.9368564,
    });
    expect(CoordinateConverter.fromLooseString('50.0619474;19.9368564')).toEqual({
      lat: 50.0619474,
      lng: 19.9368564,
    });
  });

  it.each(['5 0x;20junk', '5 0;20', '50N,20', '1e 2,20', '0x10,20', ',20', '50,', '50,20,0', '50;20,0', '91,20'])('rejects malformed pair %s', raw => {
    expect(CoordinateConverter.fromLooseString(raw)).toBeNull();
  });
  it('retains explicit signed decimals and zero without stripping internal whitespace', () => {
    expect(CoordinateConverter.fromLooseString(' -50.5 , +20.25 ')).toEqual({ lat: -50.5, lng: 20.25 });
    expect(CoordinateConverter.fromLooseString('50;20')).toEqual({ lat: 50, lng: 20 });
    expect(CoordinateConverter.fromString('0, 0')).toEqual({ lat: 0, lng: 0 });
    expect(() => CoordinateConverter.fromString('50junk,20')).toThrow();
  });
  it('returns null for invalid coordinates', () => {
    expect(CoordinateConverter.fromLooseString('not-a-coord')).toBeNull();
    expect(CoordinateConverter.fromLooseString('123,200')).toBeNull();
  });
});
