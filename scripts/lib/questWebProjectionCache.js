'use strict';

const fs = require('node:fs');
const { createHash } = require('node:crypto');
const { scoreQuestPageFeatures } = require('./questPageDepth');

// Optional private sidecar, independently bounded; failure loses reuse, not
// publication. Backend authenticates the previous file against active pointer
// and exact builder digest before passing it. No arbitrary paths in records.
const MAX_CACHE_BYTES = 96 * 1024 * 1024;
const MAX_MODEL_RECORD = 320 * 1024;
const MAX_FEATURE_RECORD = 2 * 1024 * 1024;
const MAX_COHORT_RECORD = 16 * 1024 * 1024;
const MAX_RECORDS = 3 * 4096 + 32;
const KEY = /^[0-9a-f]{64}$/;
const COHORT_KEY = /^(ru|be|uk|pl|en):(detail|city|country)$/;
const TYPES = { model: MAX_MODEL_RECORD, feature: MAX_FEATURE_RECORD, cohort: MAX_COHORT_RECORD, proof: 2048 };

function validKey(type, key) { return (type === 'cohort' ? COHORT_KEY : KEY).test(key); }
function openPrevious(file) {
  if (!file) return null;
  let fd;
  try {
    fd = fs.openSync(file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK);
    const stat = fs.fstatSync(fd);
    if (!stat.isFile() || stat.size <= 0 || stat.size > MAX_CACHE_BYTES) throw new Error('invalid cache');
    const index = new Map(), chunk = Buffer.allocUnsafe(64 * 1024), prefix = Buffer.alloc(128);
    let offset = 0, start = 0, prefixLength = 0;
    while (offset < stat.size) {
      const read = fs.readSync(fd, chunk, 0, Math.min(chunk.length, stat.size - offset), offset);
      if (!read) throw new Error('truncated cache');
      let cursor = 0;
      while (cursor < read) {
        const newline = chunk.indexOf(10, cursor);
        const end = newline < 0 || newline >= read ? read : newline;
        const copy = Math.min(end - cursor, prefix.length - prefixLength);
        if (copy > 0) { chunk.copy(prefix, prefixLength, cursor, cursor + copy); prefixLength += copy; }
        if (end < read) {
          const match = /^\{"type":"(model|feature|cohort|proof)","key":"([a-z0-9:]+)"/.exec(prefix.subarray(0, prefixLength).toString('ascii'));
          const length = offset + end - start + 1;
          if (!match || !validKey(match[1], match[2]) || length > TYPES[match[1]]
              || index.size >= MAX_RECORDS) throw new Error('invalid cache index');
          const composite = `${match[1]}:${match[2]}`;
          if (index.has(composite)) throw new Error('duplicate cache record');
          index.set(composite, [start, length]);
          start = offset + end + 1;
          prefixLength = 0;
          cursor = end + 1;
        } else cursor = read;
      }
      offset += read;
    }
    if (start !== stat.size) throw new Error('incomplete cache');
    return { fd, index };
  } catch {
    if (fd !== undefined) { try { fs.closeSync(fd); } catch { /* optional cache */ } }
    return null;
  }
}

function readRecord(previous, type, key) {
  const range = previous?.index.get(`${type}:${key}`);
  if (!range) return null;
  try {
    const data = Buffer.allocUnsafe(range[1]);
    let offset = 0;
    while (offset < data.length) {
      const read = fs.readSync(previous.fd, data, offset, data.length - offset, range[0] + offset);
      if (!read) return null;
      offset += read;
    }
    const record = JSON.parse(data.toString('utf8'));
    return record?.type === type && record?.key === key ? record.value : null;
  } catch { return null; }
}

function encodeNumbers(values, width) {
  const bytes = Buffer.allocUnsafe(values.length * width);
  for (let i = 0; i < values.length; i += 1) {
    if (width === 8) bytes.writeDoubleLE(values[i], i * width);
    else bytes.writeUInt32LE(values[i], i * width);
  }
  return bytes.toString('base64');
}

function decodeNumbers(encoded, width) {
  if (typeof encoded !== 'string' || encoded.length % 4) return null;
  const bytes = Buffer.from(encoded, 'base64');
  if (bytes.length % width || bytes.toString('base64') !== encoded) return null;
  const values = width === 8 ? new Float64Array(bytes.length / width) : new Uint32Array(bytes.length / width);
  for (let i = 0; i < values.length; i += 1) {
    const value = width === 8 ? bytes.readDoubleLE(i * width) : bytes.readUInt32LE(i * width);
    if (!Number.isSafeInteger(value) || value < 0 || (width === 8 && i > 0 && value <= values[i - 1])) return null;
    values[i] = value;
  }
  return values;
}

function projectionCache(readPath, writePath) {
  if (!writePath) return null;
  let output;
  try { output = fs.openSync(writePath, fs.constants.O_WRONLY | fs.constants.O_CREAT | fs.constants.O_EXCL | fs.constants.O_NOFOLLOW, 0o600); }
  catch { return null; }
  const previous = openPrevious(readPath);
  const written = new Set();
  const features = new Map();
  let featureKeys = new WeakMap(), bytesWritten = 0, modelHits = 0, modelMisses = 0, recomputed = 0;
  function abandon() {
    if (output === undefined) return;
    try { fs.closeSync(output); } catch { /* optional cache */ }
    output = undefined;
    try { fs.unlinkSync(writePath); } catch { /* worker will reject an incomplete cache */ }
  }
  function put(type, key, value) {
    if (output === undefined || !validKey(type, key) || written.has(`${type}:${key}`)) return;
    try {
      const data = Buffer.from(JSON.stringify({ type, key, value }) + '\n');
      if (data.length > TYPES[type]) return;
      if (bytesWritten + data.length > MAX_CACHE_BYTES || written.size >= MAX_RECORDS) { abandon(); return; }
      let offset = 0;
      while (offset < data.length) {
        const count = fs.writeSync(output, data, offset, data.length - offset);
        if (!count) { abandon(); return; }
        offset += count;
      }
      bytesWritten += data.length;
      written.add(`${type}:${key}`);
    } catch { abandon(); }
  }
  function getFeature(key) {
    if (features.has(key)) return features.get(key);
    const value = readRecord(previous, 'feature', key);
    if (!value || typeof value.path !== 'string' || typeof value.kind !== 'string'
      || !Number.isSafeInteger(value.words) || value.words < 0) return null;
    const shingles = decodeNumbers(value.shingles, 8);
    if (!shingles) return null;
    return { path: value.path, kind: value.kind, words: value.words, shingleCount: shingles.length, shingles };
  }
  return {
    getModel(key) {
      const value = readRecord(previous, 'model', key);
      const entry = value?.entry, page = entry?.page;
      if (!entry || typeof entry !== 'object' || Object.hasOwn(entry, 'quality')
          || !page || typeof page.meta !== 'object' || !Array.isArray(page.paragraphs)
          || !Array.isArray(page.facts) || !Array.isArray(page.sections)
          || page.sections.some((section) => !Array.isArray(section?.paragraphs) || !Array.isArray(section?.items))
          || (entry.kind === 'city' && (typeof value.metaInput?.cityName !== 'string'
            || !Array.isArray(value.metaInput.questTitles) || !Array.isArray(value.metaInput.places)
            || !Array.isArray(value.metaInput.nearbyCityNames)))) return null;
      return value;
    },
    noteModelReuse(reused) { if (reused) modelHits += 1; else modelMisses += 1; },
    putModel(key, value) { put('model', key, value); },
    putProof(key, pagePath, wire) {
      // The exact final wire record is bound to the corresponding unscored
      // model key. The backend checks this proof against its admitted output.
      if (output !== undefined && written.has(`model:${key}`)) {
        const wire_sha256 = createHash('sha256').update(wire).digest('hex');
        put('proof', key, { path: pagePath, wire_sha256 });
      }
    },
    getFeature,
    putFeature(key, value) {
      featureKeys.set(value, key);
      features.set(key, value);
      if (output !== undefined && !written.has(`feature:${key}`)
          && value.shingleCount * 8 * 4 / 3 <= MAX_FEATURE_RECORD - 2048)
        put('feature', key, { path: value.path, kind: value.kind, words: value.words, shingles: encodeNumbers(value.shingles, 8) });
    },
    getCohort(key, hold) {
      const value = readRecord(previous, 'cohort', key);
      if (!Array.isArray(value?.keys) || !Array.isArray(value.scores) || value.keys.length !== value.scores.length
        || value.keys.length > MAX_RECORDS || !value.thresholds) return null;
      const prepared = value.keys.map((digest) => {
        if (features.has(digest)) return features.get(digest);
        const previousPage = getFeature(digest);
        return previousPage && hold(previousPage);
      });
      if (prepared.some((page) => !page)) return null;
      const hashes = decodeNumbers(value.hashes, 8), counts = decodeNumbers(value.counts, 4);
      if (!hashes || !counts || hashes.length !== counts.length || counts.some((n) => n === 0)
        || counts.reduce((sum, n) => sum + n, 0) !== prepared.reduce((sum, page) => sum + page.shingleCount, 0)) return null;
      for (let i = 0; i < prepared.length; i += 1) {
        const score = value.scores[i];
        if (!score || !(score.ratio === null || (Number.isFinite(score.ratio) && score.ratio >= 0 && score.ratio <= 1))
          || JSON.stringify(score) !== JSON.stringify(scoreQuestPageFeatures(prepared[i], score.ratio, value.thresholds))) return null;
      }
      return { prepared, scores: value.scores, thresholds: value.thresholds, index: { hashes, counts } };
    },
    putCohort(key, state) {
      const keys = state.prepared.map((page) => featureKeys.get(page));
      if (output !== undefined && keys.every(Boolean)
          && state.index.hashes.length * 12 * 4 / 3 <= MAX_COHORT_RECORD - 1024 * 1024) put('cohort', key, { keys, scores: state.scores, thresholds: state.thresholds,
        hashes: encodeNumbers(state.index.hashes, 8), counts: encodeNumbers(state.index.counts, 4) });
      recomputed += state.recomputed;
      // Retain only one locale/kind's typed feature arrays at a time.
      features.clear();
      featureKeys = new WeakMap();
    },
    close(success) {
      if (previous) { try { fs.closeSync(previous.fd); } catch { /* optional cache */ } }
      let retained = false;
      if (!success || !bytesWritten) abandon();
      else if (output !== undefined) {
        try { fs.closeSync(output); output = undefined; retained = true; }
        catch { abandon(); }
      }
      return { modelHits, modelMisses, recomputed, bytesWritten: retained ? bytesWritten : 0 };
    },
  };
}

module.exports = { projectionCache, MAX_CACHE_BYTES };
