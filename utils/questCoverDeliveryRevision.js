/* global module */
// #4456: edge cache now isolates landscape/square. Rotate only the browser's
// immutable URL identity once; this is neither a storage version nor a timestamp.
const QUEST_COVER_DELIVERY_REVISION = 'qc_rev=4';
const COVER_URL = /^(?:https:\/\/metravel\.by)?\/quest-cover\/(?:[A-Za-z0-9._~-]+\/)*[A-Za-z0-9._~-]+\.(?:webp|png|jpe?g|avif|gif)(?:\?([A-Za-z0-9._~=&-]+))?$/i;
// Known public image-proxy parameters and existing content revisions only.
// An unrecognized parameter might be a signature or access credential.
const PUBLIC_QUERY_KEYS = new Set(['w', 'h', 'q', 'f', 'fit', 'auto', 'output', 'dpr', 'blur', 'surface', 'v', 'version', 'qc_rev']);
const positiveInteger = (value) => /^\d+$/.test(value) && Number.isSafeInteger(Number(value)) && Number(value) > 0;
const positiveDensity = (value) => /^(?:\d+(?:\.\d+)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(value) && Number.isFinite(Number(value)) && Number(value) > 0;

function reviseQuestCoverUrl(url) {
  const match = COVER_URL.exec(url);
  if (!match || !/^(?:https:\/\/metravel\.by)?\/quest-cover\//.test(url)) return url;
  const path = url.split('?')[0];
  if (/(?:^|\/)\.{1,2}(?:\/|$)/.test(path)) return url;
  const params = match[1] ? match[1].split('&') : [];
  const seen = new Map();
  const next = [];
  for (const raw of params) {
    const pair = /^([A-Za-z0-9._~-]+)=([A-Za-z0-9._~-]*)$/.exec(raw);
    if (!pair) return url;
    const [, name, value] = pair;
    if (seen.has(name) || !PUBLIC_QUERY_KEYS.has(name)) return url;
    if ((name === 'w' || name === 'h') && !positiveInteger(value)) return url;
    if (name === 'dpr' && !positiveDensity(value)) return url;
    if (name === 'surface' && value !== '' && value !== 'square') return url;
    if (name === 'qc_rev' && !/^\d+$/.test(value)) return url;
    seen.set(name, value);
    if (name !== 'qc_rev') next.push(raw);
  }
  if (seen.get('surface') === 'square' && !positiveInteger(seen.get('w') ?? '')) return url;
  next.push(QUEST_COVER_DELIVERY_REVISION);
  return `${path}?${next.join('&')}`;
}

// Only simple explicit width/DPR candidate lists are in this contract. Do not
// split or rewrite opaque data URLs or a malformed/mixed raw-comma candidate.
function reviseQuestCoverSrcSet(srcSet) {
  if (!srcSet.includes('/quest-cover/') || /(?:data:|blob:)/i.test(srcSet)) return srcSet;
  const seen = new Set();
  let kind;
  const revised = [];
  for (const entry of srcSet.split(',')) {
    const parsed = /^(\s*)(\S+)(\s+)(\S+)([wx])(\s*)$/.exec(entry);
    if (!parsed) return srcSet;
    const [, prefix, url, spacing, number, descriptorKind, suffix] = parsed;
    if ((kind && kind !== descriptorKind) || (descriptorKind === 'w' ? !positiveInteger(number) : !positiveDensity(number))) return srcSet;
    const normalized = Number(number);
    if (seen.has(normalized)) return srcSet;
    seen.add(normalized);
    kind = descriptorKind;
    revised.push(`${prefix}${reviseQuestCoverUrl(url)}${spacing}${number}${descriptorKind}${suffix}`);
  }
  return revised.join(',');
}

module.exports = { QUEST_COVER_DELIVERY_REVISION, reviseQuestCoverUrl, reviseQuestCoverSrcSet };
