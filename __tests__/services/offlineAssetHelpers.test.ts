const mockDownload = jest.fn();
const mockRemove = jest.fn();

jest.mock('@/services/offline/offlineAssets', () => ({
  __esModule: true,
  default: {
    download: (...args: unknown[]) => mockDownload(...args),
    remove: (...args: unknown[]) => mockRemove(...args),
  },
}));

import {
  collectOfflineAssetSources,
  downloadAndRewriteOfflineAssetSources,
  rewriteOfflineAssetUrls,
} from '@/services/offline/offlineAssetHelpers';

describe('offline asset packaging', () => {
  beforeEach(() => jest.clearAllMocks());

  it('collects media URLs and rewrites the snapshot to durable URIs', async () => {
    const snapshot = {
      coverImage: 'https://metravel.by/gallery/cover.webp',
      description: '<p>Фото <img src="https://metravel.by/gallery/body.jpg"></p>',
    };
    const sources = collectOfflineAssetSources(snapshot);
    expect(sources.map((item) => item.id)).toEqual(expect.arrayContaining([
      'https://metravel.by/gallery/cover.webp',
      'https://metravel.by/gallery/body.jpg',
    ]));
    mockDownload.mockImplementation(async (_key: string, values: Array<{ id: string }>) =>
      values.map((value, index) => ({ id: value.id, uri: `file:///offline/${index}.webp`, bytes: 10 })),
    );

    const packaged = await downloadAndRewriteOfflineAssetSources('travel:1', snapshot, sources);

    expect(packaged.snapshot.coverImage).toMatch(/^file:\/\/\/offline\//);
    expect(packaged.snapshot.description).toContain('file:///offline/');
    expect(packaged.assets).toHaveLength(2);
  });

  it('rewrites exact variants independently of asset order, not navigational URLs', () => {
    const base = 'https://metravel.by/gallery/x.jpg';
    const variant = `${base}?w=600&fit=cover`;
    const snapshot = {
      coverImage: base, image_url: variant, sourceLink: base, url: variant,
      description: `<a href="${base}">${base}</a><img src="${variant.replace('&', '&amp;')}" srcset="${base} 320w, ${variant.replace('&', '&amp;')} 600w"><video poster="${base}"><source src="${variant}"></video>`,
      routePoints: [{ imageUrl: variant, url: base }],
    };
    const assets = [{ id: base, uri: 'file:///offline/short.jpg', bytes: 10 }, { id: variant, uri: 'file:///offline/long.jpg', bytes: 20 }];
    const result = rewriteOfflineAssetUrls(snapshot, assets);
    expect(result).toEqual(rewriteOfflineAssetUrls(snapshot, [...assets].reverse()));
    expect(result.coverImage).toBe(assets[0].uri);
    expect(result.image_url).toBe(assets[1].uri);
    expect(result.sourceLink).toBe(base);
    expect(result.url).toBe(variant);
    expect(result.description).toBe(`<a href="${base}">${base}</a><img src="${assets[1].uri}" srcset="${assets[0].uri} 320w, ${assets[1].uri} 600w"><video poster="${assets[0].uri}"><source src="${assets[1].uri}"></video>`);
    expect(result.routePoints).toEqual([{ imageUrl: assets[1].uri, url: base }]);
    expect(snapshot.image_url).toBe(variant);
  });

  it('collects only media references and decodes HTML entities for downloading exact sources', () => {
    const base = 'https://metravel.by/gallery/x.jpg';
    const variant = `${base}?w=600&fit=cover`;
    const navigation = 'https://metravel.by/gallery/navigation.jpg';
    const input = { sourceLink: navigation, description: `<a href="${navigation}">${navigation}</a><img src="${variant.replace('&', '&amp;')}" srcset="${base} 320w, ${variant.replace('&', '&amp;')} 600w">` };
    expect(collectOfflineAssetSources(input).map(({ id }) => id).sort()).toEqual([base, variant].sort());
  });

  it('preserves srcset descriptors, comma-containing URLs and unmatched candidates', () => {
    const relative = '/gallery/x.webp?w=320&fit=cover';
    const commaUrl = 'https://metravel.by/gallery/x,y.webp?w=600';
    const remote = 'https://metravel.by/gallery/other.webp';
    const snapshot = {
      media: { cover: { src: commaUrl, variants: { card_640: commaUrl, original: remote }, srcset: `${relative} 320w, ${commaUrl} 600w, ${remote} 900w` } },
      description: `<picture><source srcset="${relative.replace('&', '&#38;')} 320w, ${commaUrl} 600w, ${remote} 900w"><img src=${commaUrl}></picture><a href="${commaUrl}">open</a>`,
    };
    const assets = [{ id: relative, uri: 'file:///offline/320.webp', bytes: 10 }, { id: commaUrl, uri: 'file:///offline/600.webp', bytes: 20 }];
    const result = rewriteOfflineAssetUrls(snapshot, assets);
    expect(result.media.cover.src).toBe(assets[1].uri);
    expect(result.media.cover.variants).toEqual({ card_640: assets[1].uri, original: remote });
    expect(result.media.cover.srcset).toBe(`${assets[0].uri} 320w, ${assets[1].uri} 600w, ${remote} 900w`);
    expect(result.description).toBe(`<picture><source srcset="${assets[0].uri} 320w, ${assets[1].uri} 600w, ${remote} 900w"><img src="${assets[1].uri}"></picture><a href="${commaUrl}">open</a>`);
  });

  it('packages article photos without adding video downloads or literal markup from plain fields', async () => {
    const poster = 'https://metravel.by/gallery/poster.jpg';
    const photo = 'https://metravel.by/gallery/photo.webp';
    const picture = 'https://metravel.by/gallery/picture.webp';
    const video = 'https://metravel.by/gallery/play.mp4';
    const webm = 'https://metravel.by/gallery/play.webm';
    const extensionlessVideo = 'https://metravel.by/media/play';
    const literal = `<img src="${photo}">`;
    const input = {
      title: literal, caption: literal, sourceLink: literal, video_url: video,
      rich_text: { description: { safe_html: literal } },
      description: `<video src="${video}" poster="${poster}"><source src="${webm}" type="video/webm"><source src="${extensionlessVideo}"></video><picture><source srcset="${extensionlessVideo} 600w" type="video/mp4"><source srcset="${picture} 600w"><img src="${photo}"></picture>`,
    };
    expect(collectOfflineAssetSources(input).map(({ id }) => id).sort()).toEqual([poster, photo, picture].sort());
    mockDownload.mockImplementation(async (_key: string, values: Array<{ id: string }>) => {
      expect(values.map(({ id }) => id).sort()).toEqual([poster, photo, picture].sort());
      return values.map(({ id }) => ({ id, uri: `file:///offline/${id.split('/').pop()}`, bytes: 10 }));
    });
    const packaged = await downloadAndRewriteOfflineAssetSources('article:1', input, collectOfflineAssetSources(input));
    expect(packaged.assets).toHaveLength(3);
    expect(packaged.snapshot.description).toContain(`src="${video}" poster="file:///offline/poster.jpg"`);
    expect(packaged.snapshot.description).toContain(`src="${webm}"`);
    expect(packaged.snapshot.description).toContain(`srcset="file:///offline/picture.webp 600w"`);
    expect(packaged.snapshot.title).toBe(literal);
    expect(packaged.snapshot.caption).toBe(literal);
    expect(packaged.snapshot.sourceLink).toBe(literal);
    expect(packaged.snapshot.rich_text.description.safe_html).toBe('<img src="file:///offline/photo.webp">');
    // Explicit, already supplied video assets remain eligible for exact rewriting.
    const supplied = rewriteOfflineAssetUrls(input, [{ id: video, uri: 'file:///offline/play.mp4', bytes: 12 }]);
    expect(supplied.video_url).toBe('file:///offline/play.mp4');
    expect(supplied.description).toContain('src="file:///offline/play.mp4"');
  });

  it('rejects an incomplete asset set instead of publishing a partial package', async () => {
    const snapshot = { coverImage: 'https://metravel.by/gallery/cover.webp' };
    mockDownload.mockResolvedValue([]);
    await expect(downloadAndRewriteOfflineAssetSources('travel:1', snapshot, collectOfflineAssetSources(snapshot)))
      .rejects.toThrow('OFFLINE_ASSET_SET_INCOMPLETE');
    expect(mockRemove).toHaveBeenCalledWith([]);
  });
});
