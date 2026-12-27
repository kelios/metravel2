const { isDjangoHttpUrl, isPythonWhitespaceOnly } = require('../../scripts/lib/questPoiInfoUrl');

describe('quest POI HTTP(S) URL shape (Django 5.2.20 contract)', () => {
  it.each([
    'https://example.com', 'http://localhost', 'https://museum.pl/ścieżka?q=1#x',
    'https://muzeум.pl', 'https://例子.中国', 'https://xn--e1afmkfd.xn--p1ai',
    'https://example.com.', 'http://127.0.0.1:8080', 'https://[::1]:443/page',
    'https://user:pass@example.com', 'https://example.com:99999', 'https://example.com:0',
    'https://x[y]@[::1]', 'https://x[y]@[::1]:443/page', 'https://[::ffff:192.0.2.1]',
    'https://' + Array(2).fill('İ'.repeat(62)).join('.') + '.com',
    'https://foo.com?query=x@y.example', 'https://foo.com#bar@example.com',
    'https://foo.éé', 'https://example.com/🙂', 'HTTPS://EXAMPLE.COM',
    'https://' + 'a'.repeat(63) + '.com', 'https://example.com/' + 'a'.repeat(2028),
  ])('accepts backend-valid URL %s', url => {
    expect(isDjangoHttpUrl(url)).toBe(true);
  });

  it.each([
    'https://example.com:123456', 'https://example', 'http://?', 'http:///example.com',
    'https://example..com', 'https://-example.com', 'https://example-.com',
    'https://example.c', 'https://example.123', 'https://256.0.0.1',
    'https://01.02.03.04', 'https://[gg::1]', 'https://[::1', 'https://foo_bar.com',
    'https://example.com\\abc', 'https://example.com/with space', 'ftp://example.com',
    'example.com', 'https://example.com\n', 'https://example.com:abc', 'https://:pass@example.com',
    'https://foo.com／x', 'https://foo.com:', 'https://[u]@example.com',
    'https://x[y]@example.com', 'https://' + Array(3).fill('İ'.repeat(63)).join('.') + '.com',
    'https://' + Array(2).fill('İ'.repeat(63)).join('.') + '.com',
    'https://' + 'a'.repeat(64) + '.com', 'https://example.com/' + 'a'.repeat(2029),
  ])('rejects backend-invalid URL %s', url => {
    expect(isDjangoHttpUrl(url)).toBe(false);
  });

  it.each(['https://foo?bar@example.com', 'https://foo#bar@example.com', 'https://user:pa?ss@example.com', 'https://foo?x@localhost'])(
    'rejects ambiguous raw userinfo and parsed-host disagreement: %s', url => {
      expect(isDjangoHttpUrl(url)).toBe(false);
    },
  );

  it('rejects brackets in credentials when the actual host is unbracketed, even for an IPvFuture-like hostname', () => {
    expect(isDjangoHttpUrl('https://x[y]@v1.foo')).toBe(false);
  });
});


describe('quest POI nonempty text (Python str.strip contract)', () => {
  it.each(['', ' ', '\t\r\n', '\u0085', '\u001c', '\u001d\u001e\u001f', '\u00a0\u2003\u202f'])('rejects whitespace-only text %j', value => {
    expect(isPythonWhitespaceOnly(value)).toBe(true);
  });
  it.each(['\ufeff', '\u200b', ' \ufeff ', ' godz. 10–18 ', '\u0085tekst\u001c'])('does not treat nonempty text as whitespace %j', value => {
    expect(isPythonWhitespaceOnly(value)).toBe(false);
  });
});
