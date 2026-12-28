import { readMobileDescription } from '@/components/travel/mobileDescriptionText';
import type { TravelFormData } from '@/types/types';
import { normalizeImportedDescriptionText } from '@/utils/descriptionTextImport';
import { plainTextToHtml } from '@/utils/htmlUtils';

export const COPY_FIELDS = ['name', 'description', 'plus', 'minus', 'recommendation', 'meta_description'] as const;
export type DraftText = Partial<Record<typeof COPY_FIELDS[number], string>>;
const FORMAT = 'metravel-text-v1';

// A bare "Basic" is an ordinary word in titles. Standalone HTTP Basic
// credentials encode a user and password separated by a colon.
function stripBasic(match: string, value: string) {
  if (value.length % 4 === 1) return match;
  // Hermes may lack atob. Scan six-bit Base64 symbols for that byte
  // without constructing a decoded credentials string.
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  let bits = 0;
  let buffer = 0;
  for (const symbol of value) {
    if (symbol === '=') break;
    buffer = (buffer << 6) | alphabet.indexOf(symbol);
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      if (((buffer >>> bits) & 255) === 58) return '';
    }
  }
  return match;
}

// Exclude URI payloads and credential-bearing fragments even when pasted as
// visible prose. The HTML tokenizer ignores attributes and raw script/frame bodies.
function withoutReferences(text: string) {
  return text
    .replace(/(?:\b(?:https?:|blob:|file:|data:|content:|ph:|assets-library:|javascript:|www\.)|\/\/)\S+/gi, '')
    .replace(/\bauthorization\s*:\s*basic\s+\S+|\bbearer\s+\S+|\beyJ[\w-]+\.[\w-]+\.[\w-]+/gi, '')
    .replace(/\bbasic\s+([a-z0-9+/]+={0,2})/gi, stripBasic)
    .replace(/(?:^|\s)\S*(?:token|signature|api[_-]?key|session[_-]?id|user[_-]?id|travel[_-]?id)\s*["']?\s*[:=]\s*\S+/gi, ' ')
    .trim();
}

export function serializeDraftText(data: TravelFormData): string {
  const fields: DraftText = {};
  for (const key of COPY_FIELDS) {
    const raw = data[key];
    if (typeof raw !== 'string' || raw.startsWith('__draft_placeholder__')) continue;
    const value = withoutReferences(readMobileDescription(raw).text);
    if (value) fields[key] = value;
  }
  if (!Object.keys(fields).length) throw new Error('Empty copy');
  return normalizeImportedDescriptionText(JSON.stringify({ format: FORMAT, fields }, null, 2));
}

export function parseDraftText(source: string): DraftText {
  const copy = JSON.parse(normalizeImportedDescriptionText(source));
  if (copy?.format !== FORMAT || Object.keys(copy).length !== 2 ||
      !copy.fields || typeof copy.fields !== 'object' || Array.isArray(copy.fields) ||
      !Object.keys(copy.fields).length || Object.keys(copy.fields).some(key => !COPY_FIELDS.some(field => field === key))) {
    throw new Error('Invalid copy');
  }
  const fields: DraftText = {};
  for (const key of COPY_FIELDS) {
    if (!Object.prototype.hasOwnProperty.call(copy.fields, key)) continue;
    const value = normalizeImportedDescriptionText(copy.fields[key]);
    if (withoutReferences(value) !== value) throw new Error('Invalid text');
    fields[key] = value;
  }
  return fields;
}

export function restoreDraftText(data: TravelFormData, fields: DraftText): TravelFormData {
  const next = { ...data };
  for (const key of COPY_FIELDS) {
    const value = fields[key];
    if (value) next[key] = key === 'name' || key === 'meta_description' ? value : plainTextToHtml(value);
  }
  return next;
}
