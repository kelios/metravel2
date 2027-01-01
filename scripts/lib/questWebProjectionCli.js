'use strict';

const fs = require('node:fs');
const { createHash } = require('node:crypto');
const { projectQuestWeb, LOCALES: LOCALE_KEYS } = require('./questWebProjection');
const { pageSpool } = require('./questPageSpool');
const { projectionCache } = require('./questWebProjectionCache');
const { streamProjection, STREAM_FORMAT } = require('./questWebProjectionOutput');

// Input bounds are per unit (#4199): the builder holds one locale at a time, so
// the header (everything outside `bundles`) and each locale's bundles section
// (its `{…}` value) are bounded on their own and the file by their sum. The
// backend writer measures the same sections. A non-file stream is resident and
// keeps the single 64 MiB bound. They stop a corrupt snapshot, not a growing
// catalog (#5294): 474 quests use 3 MiB of the header and 13 MiB of a locale.
const DEFAULT_LIMITS = Object.freeze({
  header: 64 * 1024 * 1024,
  locale: 256 * 1024 * 1024,
  stream: 64 * 1024 * 1024,
});
const MAX_INPUT_BYTES = DEFAULT_LIMITS.header + LOCALE_KEYS.length * DEFAULT_LIMITS.locale;
const MAX_OUTPUT_BYTES = 32 * 1024 * 1024;
const WINDOW_BYTES = 1024 * 1024;
const WHITESPACE = new Set([0x20, 0x0a, 0x0d, 0x09]);
const invalid = () => new Error('Invalid quest snapshot JSON');
// A refused publication bound names its unit (no content) for the backend's capacity record (#4199).
const bound = (message, unit) => Object.assign(new Error(message), { unit });

// A regular-file stdin (the backend refresher) is read by position, so the raw
// snapshot is never resident; a stream falls back to one buffer.
function fileSource(fd, size) {
  return { size, regularFile: true, read(start, end) {
    const bytes = Buffer.allocUnsafe(end - start);
    for (let offset = 0; offset < bytes.length;) {
      const count = fs.readSync(fd, bytes, offset, bytes.length - offset, start + offset);
      if (!count) throw invalid();
      offset += count;
    }
    return bytes;
  } };
}

const inputLimit = (limits) => limits.header + LOCALE_KEYS.length * limits.locale;

async function readSource(input, limits) {
  if (input === process.stdin) {
    const info = fs.fstatSync(0);
    if (info.isFile()) {
      if (info.size > inputLimit(limits)) throw new Error('Quest snapshot exceeds the input byte limit');
      return fileSource(0, info.size);
    }
  }
  let size = 0;
  const chunks = [];
  for await (const chunk of input) {
    const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += bytes.length;
    if (size > Math.min(limits.stream, inputLimit(limits))) throw new Error('Quest snapshot exceeds the input byte limit');
    chunks.push(bytes);
  }
  const buffer = Buffer.concat(chunks);
  return { size: buffer.length, read: (start, end) => buffer.subarray(start, end) };
}

function byteReader(source) {
  let base = 0, window = Buffer.alloc(0);
  return (position) => {
    if (position < base || position >= base + window.length) {
      if (position < 0 || position >= source.size) return undefined;
      base = position;
      window = source.read(position, Math.min(source.size, position + WINDOW_BYTES));
    }
    return window[position - base];
  };
}

function skipWhitespace(at, position) {
  while (WHITESPACE.has(at(position))) position += 1;
  return position;
}

function skipString(at, position) {
  for (position += 1; ; position += 1) {
    const byte = at(position);
    if (byte === undefined) throw invalid();
    if (byte === 0x5c) position += 1;
    else if (byte === 0x22) return position + 1;
  }
}

// Structural bounds only; every member that is used is validated by JSON.parse.
function skipValue(at, position) {
  const first = at(position);
  if (first === 0x22) return skipString(at, position);
  if (first === 0x7b || first === 0x5b) {
    for (let depth = 0; ; position += 1) {
      const byte = at(position);
      if (byte === undefined) throw invalid();
      if (byte === 0x22) position = skipString(at, position) - 1;
      else if (byte === 0x7b || byte === 0x5b) depth += 1;
      else if ((byte === 0x7d || byte === 0x5d) && --depth === 0) return position + 1;
    }
  }
  const start = position;
  for (let byte = at(position); byte !== undefined && byte !== 0x2c && byte !== 0x7d && byte !== 0x5d
    && !WHITESPACE.has(byte); byte = at(position)) position += 1;
  if (position === start) throw invalid();
  return position;
}

/** Byte ranges of an object's direct members; a repeated key keeps its last (valid) value, as JSON.parse does. */
function objectMembers(source, at, start) {
  let position = skipWhitespace(at, start);
  if (at(position) !== 0x7b) throw invalid();
  const members = new Map();
  position = skipWhitespace(at, position + 1);
  if (at(position) === 0x7d) return { members, end: position + 1 };
  for (;;) {
    if (at(position) !== 0x22) throw invalid();
    const keyEnd = skipString(at, position);
    const key = JSON.parse(source.read(position, keyEnd).toString('utf8'));
    position = skipWhitespace(at, keyEnd);
    if (at(position) !== 0x3a) throw invalid();
    const valueStart = skipWhitespace(at, position + 1);
    const valueEnd = skipValue(at, valueStart);
    // JSON.parse would have validated the value a repeated key replaces.
    if (members.has(key)) JSON.parse(source.read(...members.get(key)).toString('utf8'));
    members.set(key, [valueStart, valueEnd]);
    position = skipWhitespace(at, valueEnd);
    if (at(position) === 0x7d) return { members, end: position + 1 };
    if (at(position) !== 0x2c) throw invalid();
    position = skipWhitespace(at, position + 1);
  }
}

function indexSnapshot(source, limits, incremental = false, onLocaleComplete) {
  const at = byteReader(source);
  const parse = ([start, end]) => JSON.parse(source.read(start, end).toString('utf8'));
  const top = objectMembers(source, at, 0);
  if (skipWhitespace(at, top.end) !== source.size) throw invalid();
  const bundles = top.members.has('bundles') ? objectMembers(source, at, top.members.get('bundles')[0]).members : new Map();
  // Sections are measured from byte ranges before anything is parsed.
  let sections = 0;
  for (const [locale, range] of bundles) {
    if (range[1] - range[0] > limits.locale) {
      throw bound('Quest snapshot locale exceeds its byte limit', LOCALE_KEYS.includes(locale) ? `input.${locale}` : undefined);
    }
    sections += range[1] - range[0];
  }
  if (source.size - sections > limits.header) throw bound('Quest snapshot header exceeds its byte limit', 'input.header');
  const header = {};
  for (const [key, range] of top.members) {
    if (key !== 'bundles') Object.defineProperty(header, key, { value: parse(range), enumerable: true, writable: true, configurable: true });
  }
  for (const [locale, range] of bundles) {
    if (!LOCALE_KEYS.includes(locale)) parse(range);
  }
  // The builder runs under a fixed V8 heap (backend `run_builder`). A quest's
  // bundle is parsed when it is read and is not retained, so neither a whole
  // locale's JSON text nor all of its parsed bundles are resident while its
  // pages are built; the corpus grows, this peak does not. Every bundle is still
  // parsed once up front and dropped: a bundle no page reads must fail closed too.
  const bundleProofs = new WeakMap();
  const narrow = (value, maximum = 1024) => typeof value === 'string' && value.length <= maximum
    ? Buffer.from(value, 'utf16le').toString('utf16le') : null;
  const bundleSummary = (parsed) => {
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)
      || (parsed.quest_id != null && narrow(parsed.quest_id, 100) === null)
      || (parsed.content_locale != null && narrow(parsed.content_locale, 8) === null)
      || narrow(parsed.title) === null
      || (parsed.city?.name_localized != null && narrow(parsed.city.name_localized) === null)) return null;
    return { quest_id: parsed.quest_id == null ? parsed.quest_id : narrow(parsed.quest_id, 100),
      content_locale: parsed.content_locale == null ? parsed.content_locale : narrow(parsed.content_locale, 8),
      title: narrow(parsed.title),
      city: { name_localized: narrow(parsed.city?.name_localized) }, hasSteps: Array.isArray(parsed.steps) };
  };
  const lazyBundles = ([start, end]) => {
    const locale = objectMembers(source, at, start);
    if (locale.end !== end) throw invalid();
    const result = {}, proofs = new Map();
    for (const [key, range] of locale.members) {
      if (incremental) {
        const raw = source.read(...range);
        const parsed = JSON.parse(raw.toString('utf8'));
        // Even a bundle requiring a full read must be keyed by its original bytes.
        proofs.set(key, { digest: createHash('sha256').update(raw).digest('hex'), summary: bundleSummary(parsed) });
      } else parse(range);
      Object.defineProperty(result, key, { get: () => parse(range), enumerable: true, configurable: true });
    }
    if (incremental) bundleProofs.set(result, proofs);
    return result;
  };
  const completed = new Set();
  return { header, bundles: (locale) => (bundles.has(locale) ? lazyBundles(bundles.get(locale)) : undefined),
    bundleProof: (localeBundles, key) => bundleProofs.get(localeBundles)?.get(key),
    completeLocale(locale) {
      // Only actual positioned regular-file stdin can emit a reclaimable range.
      // Keep the scanner's exact byte offsets; no content, rounded range or early marker.
      if (!source.regularFile || !onLocaleComplete || !LOCALE_KEYS.includes(locale) || !bundles.has(locale)) return;
      if (completed.has(locale)) throw invalid();
      const [start, end] = bundles.get(locale);
      if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || start >= end || end > source.size) throw invalid();
      completed.add(locale);
      onLocaleComplete(locale, start, end);
    } };
}

// The whole-corpus document under one output bound: the default, for a worker
// that does not ask for the stream. Byte-identical to
// JSON.stringify({ schema_version, pages, discovery }), one page at a time.
function writeDocument(output, project) {
  let written = 0, first = true;
  const write = (text) => {
    written += Buffer.byteLength(text);
    if (written > MAX_OUTPUT_BYTES) throw bound('Quest projection exceeds the output byte limit', 'output');
    output.write(text);
  };
  write('{"schema_version":2,"pages":[');
  const discovery = project((page) => {
    write((first ? '' : ',') + JSON.stringify(page));
    first = false;
  });
  write(`],"discovery":${JSON.stringify(discovery)}}`);
  output.write('\n');
}

// The worker selects the output with QUEST_WEB_OUTPUT (#4204): absent keeps the
// document, `ndjson-v1` streams bounded lines, anything else fails closed.
async function runProjectionCli(catalogs, {
  input = process.stdin, output = process.stdout, error = process.stderr, limits = DEFAULT_LIMITS,
  format = process.env.QUEST_WEB_OUTPUT, outputLimits,
  inputLifecycle = process.env.QUEST_WEB_INPUT_LIFECYCLE === '1',
} = {}) {
  let cache = null;
  let success = false;
  try {
    if (format !== undefined && format !== STREAM_FORMAT) throw new Error('Unsupported quest projection output');
    // Only the worker's bounded, private NDJSON path opts in. A legacy worker
    // or caller never supplies these; full output and admission remain exact.
    if (format === STREAM_FORMAT && process.env.QUEST_WEB_CACHE_WRITE) {
      cache = projectionCache(process.env.QUEST_WEB_CACHE_READ, process.env.QUEST_WEB_CACHE_WRITE);
    }
    const onLocaleComplete = inputLifecycle && format === STREAM_FORMAT
      ? (locale, start, end) => error.write(`Quest projection consumed locale=${locale} start=${start} end=${end}\n`)
      : undefined;
    const source = indexSnapshot(await readSource(input, limits), limits, Boolean(cache), onLocaleComplete);
    const spool = pageSpool();
    try {
      const project = (emitPage) => projectQuestWeb(source, catalogs, emitPage, spool, cache);
      if (format === STREAM_FORMAT) streamProjection(output, project, outputLimits,
        cache ? (page, modelKey, line) => cache.putProof(modelKey, page.canonical_path, line) : undefined);
      else writeDocument(output, project);
    } finally {
      spool.close();
    }
    success = true;
    return true;
  } catch (failure) {
    // Do not echo a malformed private snapshot or JSON parser excerpts; a
    // refused bound is named by its fixed unit only.
    if (failure && typeof failure.unit === 'string') error.write(`Quest public projection bound exceeded: ${failure.unit}\n`);
    error.write('Quest public projection rejected the private snapshot\n');
    process.exitCode = 1;
    return false;
  } finally {
    if (cache) {
      const stats = cache.close(success);
      if (success) error.write(`Quest projection reuse models=${stats.modelHits} rebuilt=${stats.modelMisses} scored=${stats.recomputed} cache_bytes=${stats.bytesWritten}\n`);
    }
  }
}

module.exports = { runProjectionCli, MAX_INPUT_BYTES, MAX_OUTPUT_BYTES };
