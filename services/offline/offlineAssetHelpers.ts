import { decode } from 'html-entities';
import { rewriteStartTags, tokenizeHtml } from '@/utils/htmlTokens';
import { resolveMediaVariantUrl } from '@/utils/travelMediaVariants';
import offlineAssets from './offlineAssets';
import type {
  OfflineAssetDownloadOptions,
  OfflineAssetSource,
} from './offlineAssets.types';
import type { OfflineStoredAsset } from './types';

const MEDIA_KEY_PATTERN = /(?:image|photo|thumb|cover|poster|avatar|gallery|video|lqip)/i;
const PHOTO_KEY_PATTERN = /(?:image|photo|thumb|cover|poster|avatar|gallery|lqip)/i;
const PHOTO_URL_PATTERN = /\.(?:jpe?g|png|webp|gif|avif)(?:[?#&]|$)/i;
const NON_PHOTO_URL_PATTERN = /\.(?:mp4|webm|mov|m4v|ogg|ogv|mp3|wav|m3u8)(?:[?#&]|$)/i;
const RICH_HTML_KEY_PATTERN = /^(?:description|descriptionHtml|safeHtml|safe_html|recommendation|plus|minus|rich_text|html)$/i;
const NAVIGATION_KEY_PATTERN = /(?:href|link|caption|description|story|title|alt|name)/i;
const SRCSET_KEY_PATTERN = /^srcset(?:_|$)/i;
const MEDIA_VARIANT_KEY = /^(?:original|(?:thumb|card|hero|print)_\d+)$/;
const visitKey = (parent: string, key: string): string =>
  parent === 'variants' && MEDIA_VARIANT_KEY.test(key) ? 'image' : key;
const MEDIA_URL_PATTERN = /^(?:https?:\/\/|\/)/i;
const MEDIA_TAGS = ['img', 'source', 'video'];

// Follow the HTML srcset candidate rules: a URL may itself contain a comma.
// Keep descriptors and separators verbatim; replace only the URL span.
function mapSrcset(raw: string, map: (url: string) => string): string {
  let cursor = 0;
  let output = '';
  let i = 0;
  while (i < raw.length) {
    while (i < raw.length && /[\s,]/.test(raw[i])) i += 1;
    if (i >= raw.length) break;
    const start = i;
    while (i < raw.length && !/\s/.test(raw[i])) i += 1;
    let end = i;
    while (end > start && raw[end - 1] === ',') end -= 1;
    output += raw.slice(cursor, start) + map(raw.slice(start, end));
    cursor = end;
    if (end < i) continue;
    let depth = 0;
    while (i < raw.length && (depth > 0 || raw[i] !== ',')) {
      if (raw[i] === '(') depth += 1;
      if (raw[i] === ')') depth = Math.max(0, depth - 1);
      i += 1;
    }
  }
  return output + raw.slice(cursor);
}

function mapHtmlMedia(html: string, map: (url: string) => string, photoOnly: boolean): string {
  // <source> has two quite different roles. Only a picture source is photo
  // content: a video/audio source can be extensionless or look like an image.
  const pictureSources = new Set<number>();
  if (photoOnly) {
    const containers: string[] = [];
    for (const token of tokenizeHtml(html)) {
      if (token.kind === 'start') {
        if (token.name === 'source' && containers.at(-1) === 'picture') pictureSources.add(token.start);
        if (['picture', 'video', 'audio'].includes(token.name)) containers.push(token.name);
      } else if (token.kind === 'end') {
        const last = containers.lastIndexOf(token.name);
        if (last >= 0) containers.length = last;
      }
    }
  }
  const mapAttributeUrl = (raw: string): string => {
    const decoded = decode(raw, { scope: 'attribute' });
    const mapped = map(decoded);
    // Preserve original byte spelling when the URL wasn't changed.
    return mapped === decoded ? raw : mapped;
  };
  return rewriteStartTags(html, MEDIA_TAGS, (token) => {
    let changed = false;
    for (const attr of token.attrs) {
      if (attr.value === null) continue;
      const previous = attr.value;
      const declaredType = token.attrs.find(({ name }) => name === 'type')?.value?.trim().toLowerCase();
      const picturePhoto = pictureSources.has(token.start) && (!declaredType || declaredType.startsWith('image/'));
      const photoSource = token.name === 'img' || (picturePhoto && (attr.name !== 'src' ||
        declaredType?.startsWith('image/') || PHOTO_URL_PATTERN.test(decode(previous, { scope: 'attribute' }))));
      const poster = token.name === 'video' && attr.name === 'poster';
      if (poster || (attr.name === 'src' && (!photoOnly || photoSource))) {
        attr.value = mapAttributeUrl(previous);
      } else if (attr.name === 'srcset' && token.name !== 'video' && (!photoOnly || photoSource)) {
        attr.value = mapSrcset(previous, mapAttributeUrl);
      }
      if (attr.value !== previous) changed = true;
    }
    return changed ? undefined : false;
  });
}

function mapMediaString(value: string, key: string, map: (url: string) => string, photoOnly = false): string {
  if (SRCSET_KEY_PATTERN.test(key)) return mapSrcset(value, map);
  const mediaKey = photoOnly ? PHOTO_KEY_PATTERN.test(key) || (/^src(?:_|$)/i.test(key) && PHOTO_URL_PATTERN.test(value))
    : MEDIA_KEY_PATTERN.test(key) || /^src(?:_|$)/i.test(key);
  if (!NAVIGATION_KEY_PATTERN.test(key) && mediaKey) {
    const trimmed = value.trim();
    if (MEDIA_URL_PATTERN.test(trimmed)) {
      const mapped = map(trimmed);
      return mapped === trimmed ? value : mapped;
    }
  }
  // Only actual media attributes, never anchors or plain text in rich HTML.
  return RICH_HTML_KEY_PATTERN.test(key) && value.includes('<') ? mapHtmlMedia(value, map, photoOnly) : value;
}

export function collectOfflineAssetSources(value: unknown, maxAssets = 12): OfflineAssetSource[] {
  const sources = new Map<string, string>();
  const pending: Array<{ value: unknown; key: string; depth: number }> = [{ value, key: '', depth: 0 }];
  const visited = new Set<object>();

  while (pending.length && sources.size < maxAssets) {
    const current = pending.shift();
    if (!current || current.depth > 16 || current.value == null) continue;
    if (typeof current.value === 'string') {
      mapMediaString(current.value, current.key, (url) => {
        if (sources.size < maxAssets && MEDIA_URL_PATTERN.test(url) && !NON_PHOTO_URL_PATTERN.test(url)) {
          const resolved = resolveMediaVariantUrl(url);
          if (resolved) sources.set(url, resolved);
        }
        return url;
      }, true);
      continue;
    }
    if (typeof current.value !== 'object' || visited.has(current.value as object)) continue;
    visited.add(current.value as object);
    for (const [key, child] of Object.entries(current.value)) {
      pending.push({ value: child, key: Array.isArray(current.value) ? current.key : visitKey(current.key, key), depth: current.depth + 1 });
    }
  }
  return Array.from(sources, ([id, url]) => ({ id, url }));
}

export function rewriteOfflineAssetUrls<T>(snapshot: T, assets: OfflineStoredAsset[]): T {
  if (!assets.length) return snapshot;
  const byId = new Map(assets.map(({ id, uri }) => [id, uri]));
  const map = (url: string) => byId.get(url) ?? url;
  const visit = (value: unknown, key: string): unknown => {
    if (typeof value === 'string') return mapMediaString(value, key, map);
    if (Array.isArray(value)) return value.map((child) => visit(child, key));
    if (value && typeof value === 'object') {
      return Object.fromEntries(Object.entries(value).map(([field, child]) => [field, visit(child, visitKey(key, field))]));
    }
    return value;
  };
  return visit(snapshot, '') as T;
}

export async function downloadAndRewriteOfflineAssets<T>(
  packageKey: string,
  snapshot: T,
  maxAssets = 12,
  options: OfflineAssetDownloadOptions = {},
): Promise<{ snapshot: T; assets: OfflineStoredAsset[] }> {
  const sources = collectOfflineAssetSources(snapshot, maxAssets);
  return downloadAndRewriteOfflineAssetSources(packageKey, snapshot, sources, options);
}

export async function downloadAndRewriteOfflineAssetSources<T>(
  packageKey: string,
  snapshot: T,
  sources: OfflineAssetSource[],
  options: OfflineAssetDownloadOptions = {},
): Promise<{ snapshot: T; assets: OfflineStoredAsset[] }> {
  const assets = await offlineAssets.download(packageKey, sources, options);
  if (sources.length > 0 && assets.length !== sources.length) {
    await offlineAssets.remove(assets);
    throw new Error('OFFLINE_ASSET_SET_INCOMPLETE');
  }
  return { snapshot: rewriteOfflineAssetUrls(snapshot, assets), assets };
}
