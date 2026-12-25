import { nativeArticleImageDescriptor as describeAsset } from '@/components/article/nativeArticleImageDescriptor';

describe('nativeArticleImageDescriptor', () => {
  it.each([
    ['file:///cache/photo.JPG', undefined, undefined, 'photo.jpg', 'image/jpeg'],
    ['content://photos/opaque', ' IMAGE/HEIC ', '../bad name.JPG', 'bad_name.heic', 'image/heic'],
    ['file:///cache/a.jpeg', 'image/png', undefined, 'a.png', 'image/png'],
    ['file:///cache/a.HEIF', undefined, undefined, 'a.heif', 'image/heif'],
    ['file:///cache/a.webp', null, undefined, 'a.webp', 'image/webp'],
    ['file:///cache/a.gif?token=x', 'application/octet-stream', undefined, 'a.gif', 'image/gif'],
    ['content://photos/opaque', undefined, 'a.PNG', 'a.png', 'image/png'],
    ['content://photos/opaque', 'image/heif-sequence', 'a.heif', 'a.heif', 'image/heif-sequence'],
  ])('prefers actual known metadata and normalizes name: %s (%s)', (uri, mimeType, fileName, name, type) => {
    expect(describeAsset({ uri, mimeType, fileName })).toEqual({ uri, name, type });
  });
  it.each([
    ['file:///cache/a.jpg', 'image/svg+xml', undefined],
    ['file:///cache/a.jpg', 'application/pdf', undefined],
    ['file:///cache/a.jpg', 'image/png;evil=1', undefined],
    ['file:///cache/a.jpg', '', undefined],
    ['content://photos/opaque', undefined, undefined],
    ['file:///cache/a.jpg', undefined, 'a.png'],
    ['', 'image/jpeg', 'a.jpg'],
  ])('rejects unsupported, ambiguous or unknown assets: %s (%s)', (uri, mimeType, fileName) => {
    expect(describeAsset({ uri, mimeType, fileName })).toBeNull();
  });
});
