import { isPrivateOrLocalHost, isBareMediaEndpointUrl, normalizeMediaUrl, toLegacyResizePath } from '@/utils/mediaUrl';

describe('normalizeMediaUrl', () => {
  it('returns empty string for null/undefined/empty', () => {
    expect(normalizeMediaUrl(null)).toBe('');
    expect(normalizeMediaUrl(undefined)).toBe('');
    expect(normalizeMediaUrl('')).toBe('');
    expect(normalizeMediaUrl('   ')).toBe('');
  });

  it('returns data: URIs as-is', () => {
    const dataUri = 'data:image/png;base64,abc123';
    expect(normalizeMediaUrl(dataUri)).toBe(dataUri);
  });

  it('returns blob: URIs as-is', () => {
    const blobUri = 'blob:http://localhost/abc';
    expect(normalizeMediaUrl(blobUri)).toBe(blobUri);
  });

  it('returns absolute http URLs as-is', () => {
    const url = 'https://cdn.example.com/img.jpg';
    expect(normalizeMediaUrl(url)).toBe(url);
  });

  it('rewrites private absolute media URLs through the configured API origin', () => {
    const original = process.env.EXPO_PUBLIC_API_URL;
    process.env.EXPO_PUBLIC_API_URL = 'https://metravel.by/api';
    try {
      expect(
        normalizeMediaUrl('http://192.168.50.36/quest-cover/quests/8/main/cover.png?version=2'),
      ).toBe('https://metravel.by/quest-cover/quests/8/main/cover.png?version=2');
    } finally {
      process.env.EXPO_PUBLIC_API_URL = original;
    }
  });

  it('fixes malformed double-host absolute URLs', () => {
    const url =
      'http://192.168.50.36https://metravellocal.s3.amazonaws.com/quests/5/poster/video.mp4?X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Signature=test';

    expect(normalizeMediaUrl(url)).toBe(
      'https://metravellocal.s3.amazonaws.com/quests/5/poster/video.mp4',
    );
  });

  it('does not break valid urls with https in query params', () => {
    const url = 'https://example.com/video?redirect=https://other.com';
    expect(normalizeMediaUrl(url)).toBe(url);
  });

  it('prefixes relative URLs with API host', () => {
    const original = process.env.EXPO_PUBLIC_API_URL;
    process.env.EXPO_PUBLIC_API_URL = 'http://192.168.50.36';
    try {
      expect(normalizeMediaUrl('/uploads/photo.jpg')).toBe(
        'http://192.168.50.36/uploads/photo.jpg',
      );
    } finally {
      process.env.EXPO_PUBLIC_API_URL = original;
    }
  });

  it('strips /api suffix from base when prefixing', () => {
    const original = process.env.EXPO_PUBLIC_API_URL;
    process.env.EXPO_PUBLIC_API_URL = 'http://host.com/api';
    try {
      expect(normalizeMediaUrl('/media/img.jpg')).toBe(
        'http://host.com/media/img.jpg',
      );
    } finally {
      process.env.EXPO_PUBLIC_API_URL = original;
    }
  });

  it('adds slash between prefix and relative path without leading slash', () => {
    const original = process.env.EXPO_PUBLIC_API_URL;
    process.env.EXPO_PUBLIC_API_URL = 'http://host.com';
    try {
      expect(normalizeMediaUrl('uploads/img.jpg')).toBe(
        'http://host.com/uploads/img.jpg',
      );
    } finally {
      process.env.EXPO_PUBLIC_API_URL = original;
    }
  });

  it('trims whitespace from input', () => {
    expect(normalizeMediaUrl('  https://cdn.com/x.jpg  ')).toBe('https://cdn.com/x.jpg');
  });

  it('upgrades insecure metravel absolute urls to https', () => {
    expect(normalizeMediaUrl('http://metravel.by/address-image/123/file.jpg')).toBe(
      'https://metravel.by/address-image/123/file.jpg',
    );
    expect(normalizeMediaUrl('http://cdn.metravel.by/travel-image/1/photo.jpg')).toBe(
      'https://cdn.metravel.by/travel-image/1/photo.jpg',
    );
  });

  // #1182: у точки без картинки сериализатор отдаёт `base_url + ''`, и каждая
  // отрисовка уходила в гарантированный 404 вместо плейсхолдера.
  it('drops a bare media endpoint root instead of requesting it', () => {
    expect(normalizeMediaUrl('https://metravel.by/address-image/')).toBe('');
    expect(normalizeMediaUrl('https://metravel.by/address-image')).toBe('');
    expect(normalizeMediaUrl('/gallery/')).toBe('');
  });
});

// #1182: голый корень медиа-роута приходит из API вместо `null`.
describe('isBareMediaEndpointUrl', () => {
  it('flags empty values and media endpoint roots', () => {
    expect(isBareMediaEndpointUrl(null)).toBe(true);
    expect(isBareMediaEndpointUrl('   ')).toBe(true);
    expect(isBareMediaEndpointUrl('https://metravel.by/address-image/')).toBe(true);
    expect(isBareMediaEndpointUrl('https://metravel.by/travel-image')).toBe(true);
    expect(isBareMediaEndpointUrl('/travel-description-image/')).toBe(true);
    expect(isBareMediaEndpointUrl('/gallery/?w=320')).toBe(true);
  });

  it('keeps real files under the same routes', () => {
    expect(isBareMediaEndpointUrl('https://metravel.by/address-image/123/file.jpg')).toBe(false);
    expect(
      isBareMediaEndpointUrl('https://metravel.by/gallery/3664/conversions/x-detail_hd.jpg'),
    ).toBe(false);
    expect(isBareMediaEndpointUrl('/travel-image/1/photo.webp?w=480')).toBe(false);
  });

  it('does not confuse a route name inside a query with a bare root', () => {
    expect(isBareMediaEndpointUrl('https://metravel.by/x.jpg?src=/gallery/')).toBe(false);
  });
});

// #1176: прямая ссылка на бакет не понимает `w` и отдаёт мастер. Маршруты берутся
// из `route_behavior` в `GET /api/media/proxy-contract` (v4): `legacy_upload`
// обслуживает `uploads/**`, `legacy_conversion` — `**/conversions/**`.
describe('toLegacyResizePath', () => {
  it('routes a legacy uploads key to the first-party resize route', () => {
    expect(
      toLegacyResizePath(
        'https://metravelprod.s3.eu-north-1.amazonaws.com/uploads/1591620319350_original.jpg',
      ),
    ).toBe('/media-resize/uploads/1591620319350_original.jpg');
  });

  it('routes a legacy conversions key to the legacy resize route', () => {
    expect(
      toLegacyResizePath(
        'https://metravelprod.s3.eu-north-1.amazonaws.com/3994/conversions/HcQK-detail_hd.jpg',
      ),
    ).toBe('/media-resize/legacy/3994/conversions/HcQK-detail_hd.jpg');
  });

  it('accepts path-style and region-less bucket hosts', () => {
    expect(
      toLegacyResizePath('https://s3.eu-north-1.amazonaws.com/metravelprod/uploads/photo.jpg'),
    ).toBe('/media-resize/uploads/photo.jpg');
    expect(
      toLegacyResizePath('https://metravelprod.s3.amazonaws.com/uploads/photo.jpg'),
    ).toBe('/media-resize/uploads/photo.jpg');
  });

  it('drops S3 signature params but keeps the cache buster', () => {
    expect(
      toLegacyResizePath(
        'https://metravelprod.s3.eu-north-1.amazonaws.com/uploads/photo.jpg?v=42&X-Amz-Signature=abc&X-Amz-Expires=60',
      ),
    ).toBe('/media-resize/uploads/photo.jpg?v=42');
  });

  it('unwraps weserv and strips v2 signatures without changing the encoded object key', () => {
    const origin =
      'https://metravelprod.s3.eu-north-1.amazonaws.com/uploads/%D0%98%D0%B7%D0%BE%D0%B1%D1%80%D0%B0%D0%B6%D0%B5%D0%BD%D0%B8%D0%B5%201.jpg?v=42&AWSAccessKeyId=key&Signature=sig&Expires=60';
    const wrapped = `https://images.weserv.nl/?url=${encodeURIComponent(origin)}&w=1600`;

    expect(toLegacyResizePath(wrapped)).toBe(
      '/media-resize/uploads/%D0%98%D0%B7%D0%BE%D0%B1%D1%80%D0%B0%D0%B6%D0%B5%D0%BD%D0%B8%D0%B5%201.jpg?v=42',
    );
  });

  it('decodes html query separators before removing signature params', () => {
    expect(
      toLegacyResizePath(
        'https://metravelprod.s3.amazonaws.com/uploads/photo.jpg?v=42&amp;X-Amz-Signature=abc&amp;X-Amz-Expires=60',
      ),
    ).toBe('/media-resize/uploads/photo.jpg?v=42');
  });

  it('does not invent a route for bucket classes that have none', () => {
    // `**/responsive-images/**` удалён целиком в #1157, плоский корень живёт под
    // family-роутами: переписывать их некуда, и молча ломать ссылку нельзя.
    expect(
      toLegacyResizePath(
        'https://metravelprod.s3.eu-north-1.amazonaws.com/540/responsive-images/x.jpg',
      ),
    ).toBeNull();
    expect(
      toLegacyResizePath('https://metravelprod.s3.eu-north-1.amazonaws.com/abc123.webp'),
    ).toBeNull();
    expect(
      toLegacyResizePath(
        'https://metravelprod.s3.eu-north-1.amazonaws.com/540/responsive-images/conversions/x.jpg',
      ),
    ).toBeNull();
    expect(
      toLegacyResizePath(
        'https://metravelprod.s3.eu-north-1.amazonaws.com/1/conversions/2/conversions/x.jpg',
      ),
    ).toBeNull();
    expect(
      toLegacyResizePath('https://metravelprod.s3.eu-north-1.amazonaws.com/Uploads/x.jpg'),
    ).toBeNull();
    expect(
      toLegacyResizePath('https://metravelprod.s3.eu-north-1.amazonaws.com/uploads/video.mp4'),
    ).toBeNull();
  });

  it('leaves foreign buckets and non-storage urls alone', () => {
    expect(
      toLegacyResizePath('https://other-bucket.s3.eu-north-1.amazonaws.com/uploads/photo.jpg'),
    ).toBeNull();
    expect(toLegacyResizePath('https://metravel.by/gallery/1/photo.webp')).toBeNull();
    expect(toLegacyResizePath('https://example.com/uploads/photo.jpg')).toBeNull();
    expect(toLegacyResizePath('')).toBeNull();
  });

  // #1204: временный rewrite снят. Обе причины, ради которых он существовал,
  // закрыты на бэкенде — family-роут режет по лестнице (#1195/#1201/#1168) и с
  // #1920 кэшируется nginx, — поэтому conversion-ключ за family-роутом остаётся
  // собой и адресуется штатно.
  it('leaves a first-party family conversion url on its own route', () => {
    expect(toLegacyResizePath('/travel-image/682/conversions/10f0a8f2.webp?w=960')).toBeNull();
    expect(
      toLegacyResizePath('https://metravel.by/address-image/15862/conversions/5723e78a.webp?w=320'),
    ).toBeNull();
  });

  // Прямая ссылка в бакет — ровно та причина, по которой rewrite остаётся: S3 не
  // понимает `?w=` и отдаёт мастер целиком (замер 2026-08-02 в `utils/mediaUrl.ts`).
  it('still routes a direct bucket conversion url to the legacy resize route', () => {
    expect(
      toLegacyResizePath(
        'https://metravelprod.s3.eu-north-1.amazonaws.com/682/conversions/10f0a8f2.webp?w=960',
      ),
    ).toBe('/media-resize/legacy/682/conversions/10f0a8f2.webp?w=960');
    expect(
      toLegacyResizePath(
        'https://s3.eu-north-1.amazonaws.com/metravelprod/15862/conversions/5723e78a.webp?w=320',
      ),
    ).toBe('/media-resize/legacy/15862/conversions/5723e78a.webp?w=320');
  });

  it('does not rewrite first-party family urls outside the conversions class', () => {
    // Плоский корень бакета своего legacy-роута не имеет: переписывание дало бы 404.
    expect(toLegacyResizePath('/gallery/cd701fc3.webp?w=320')).toBeNull();
    expect(toLegacyResizePath('https://metravel.by/quest-cover/12/cover.webp?w=320')).toBeNull();
  });

  it('does not rewrite a foreign host that mimics the family route', () => {
    expect(
      toLegacyResizePath('https://example.com/travel-image/1/conversions/x.webp?w=320'),
    ).toBeNull();
  });
});

describe('shared private/local media host classification', () => {
  it.each([
    ['localhost', true], [' LOCALHOST ', true], ['127.0.0.1', true],
    ['10.0.0.1', true], ['192.168.0.1', true], ['172.16.0.1', true],
    ['172.29.2.3', true], ['172.31.0.1', true], ['172.15.0.1', false],
    ['172.32.0.1', false], ['127.0.0.2', false], ['::1', false],
    ['example.com', false], ['metravel.by', false], ['', false],
  ])('preserves current host policy for %s', (host, expected) => {
    expect(isPrivateOrLocalHost(host)).toBe(expected)
  })
})

describe('canonical API media fallback', () => {
  const { buildApiPrefixedUrl } = jest.requireActual<typeof import('@/utils/mediaUrl')>('@/utils/mediaUrl')
  it.each([
    ['https://metravel.by/api', '/gallery/p.jpg?size=2#local', 'https://metravel.by/api/gallery/p.jpg?size=2'],
    ['http://localhost:8000/api/', 'http://localhost:8000/media/p.jpg', 'http://localhost:8000/api/media/p.jpg'],
    ['https://preprod.metravel.by/api', '/uploads/p.jpg', 'https://preprod.metravel.by/api/uploads/p.jpg'],
    ['https://metravel.by/api', 'https://metravel.by/api/media/p.jpg', null],
    ['https://metravel.by/api', '/API/media/p.jpg', null],
    ['https://metravel.by/api', 'https://external.example/media/p.jpg?signature=secret', null],
    ['https://metravel.by/api', '//external.example/media/p.jpg', null],
    ['https://metravel.by/api', 'file:///local/p.jpg', null],
    ['https://metravel.by/api', 'data:image/png;base64,abc', null],
    ['https://metravel.by/api', 'blob:https://metravel.by/image-id', null],
    ['https://metravel.by/api', 'https://user:pass@metravel.by/gallery/p.jpg', null],
    ['https://metravel.by/api', 'http://metravel.by/gallery/p.jpg', null],
    ['http://10.0.0.2:8000/api', 'uploads/p.jpg', 'http://10.0.0.2:8000/api/uploads/p.jpg'],
    ['https://metravel.by/service/api', '/service/api/media/p.jpg', null],
    ['https://metravel.by/service/api', '/media/p.jpg?x=1', 'https://metravel.by/service/api/media/p.jpg?x=1'],
    ['https://metravel.by/API', '/media/p.jpg', 'https://metravel.by/api/media/p.jpg'],
    ['https://user:pass@metravel.by/api', '/media/p.jpg', null],
    ['https://metravel.by/api', '', null],
    ['https://metravel.by', '/media/p.jpg', null],
    ['not a URL/api', '/media/p.jpg', null],
  ])('gets fallback only for eligible source at %s: %s', (base, src, expected) => {
    expect(buildApiPrefixedUrl(src, base)).toBe(expected)
  })
})


it('gallery re-exports the shared API candidate and preserves same-origin retry only (#5063)', () => {
  const { buildApiPrefixedUrl: shared } = jest.requireActual<typeof import('@/utils/mediaUrl')>('@/utils/mediaUrl');
  const { buildApiPrefixedUrl: gallery } = jest.requireActual<typeof import('@/components/travel/gallery/utils')>('@/components/travel/gallery/utils');
  const previous = process.env.EXPO_PUBLIC_API_URL;
  try {
    process.env.EXPO_PUBLIC_API_URL = 'https://metravel.by/api';
    expect(gallery('/media/example.jpg?size=2#local')).toBe('https://metravel.by/api/media/example.jpg?size=2');
    expect(gallery('https://external.example/media/example.jpg?signature=secret')).toBeNull();
    expect(gallery).toBe(shared);
  } finally {
    if (previous === undefined) delete process.env.EXPO_PUBLIC_API_URL;
    else process.env.EXPO_PUBLIC_API_URL = previous;
  }
});
