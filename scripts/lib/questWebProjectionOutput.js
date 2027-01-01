'use strict';

const { LOCALES } = require('./questWebProjection');

const STREAM_FORMAT = 'ndjson-v1';
// Fuses against a runaway projection, equal to the backend's `web_projection_output`.
// They are not a catalog size (#5294): 474 quests use 2,778 pages and 10 MiB of RU.
const STREAM_LIMITS = Object.freeze({ locale: 128 * 1024 * 1024, discovery: 32 * 1024 * 1024, pages: 65536 });

// A refused bound names its fixed unit (no content) for the backend's capacity record.
function exceeded(unit) {
  return Object.assign(new Error('Quest projection exceeds its output limit'), { unit });
}

// ndjson-v1 (#4204): a header line, one page per line in projection order and a
// final `{"discovery":…}` line. A unit is charged the UTF-8 bytes of its lines
// including each LF; RU landings share the RU budget. Nothing is written for a
// refused record, and the worker discards the stream of a failed builder.
function streamProjection(output, project, limits = STREAM_LIMITS, onRecord) {
  const used = new Map();
  let pages = 0;
  output.write(`{"schema_version":2,"format":"${STREAM_FORMAT}"}\n`);
  const discovery = project((page, modelKey) => {
    if (!LOCALES.includes(page.locale)) throw new Error('Quest projection page has no publication locale');
    if (++pages > limits.pages) throw exceeded('pages');
    const line = Buffer.from(JSON.stringify(page) + '\n');
    const bytes = (used.get(page.locale) || 0) + line.length;
    if (bytes > limits.locale) throw exceeded(`output.${page.locale}`);
    used.set(page.locale, bytes);
    if (onRecord) onRecord(page, modelKey, line);
    output.write(line);
  });
  const trailer = Buffer.from(JSON.stringify({ discovery }) + '\n');
  if (trailer.length > limits.discovery) throw exceeded('output.discovery');
  output.write(trailer);
}

module.exports = { streamProjection, STREAM_FORMAT, STREAM_LIMITS };
