'use strict';

const { questPageScoreThresholds, scoreQuestPageFeatures } = require('./questPageDepth');

// Delta maps retain only changed feature hashes. Large deltas use the proven
// full cohort path instead of risking the fixed V8 heap.
const MAX_DELTA_SHINGLES = 100000;

function lowerBound(sorted, value) {
  let lo = 0, hi = sorted.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (sorted[mid] < value) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

function countAt(index, shingle) {
  const offset = lowerBound(index.hashes, shingle);
  return index.hashes[offset] === shingle ? index.counts[offset] : 0;
}

// Frequency index uses typed arrays, not global JS Map/strings. Each page's
// shingles are already a unique sorted set, identical to the existing scorer.
function buildFeatureIndex(prepared) {
  const hashes = new Float64Array(prepared.reduce((sum, page) => sum + page.shingles.length, 0));
  let offset = 0;
  for (const page of prepared) {
    hashes.set(page.shingles, offset);
    offset += page.shingles.length;
  }
  hashes.sort();
  const counts = new Uint32Array(hashes.length);
  let length = 0;
  for (let i = 0; i < hashes.length; i += 1) {
    const value = hashes[i];
    if (length && hashes[length - 1] === value) counts[length - 1] += 1;
    else { hashes[length] = value; counts[length] = 1; length += 1; }
  }
  return { hashes: hashes.subarray(0, length), counts: counts.subarray(0, length) };
}

function scoreFromIndex(page, cohortSize, index, options) {
  let ratio = null;
  if (cohortSize >= 2 && page.shingles.length) {
    let own = 0;
    for (const shingle of page.shingles) if (countAt(index, shingle) === 1) own += 1;
    ratio = own / page.shingles.length;
  }
  return scoreQuestPageFeatures(page, ratio, options);
}

function full(prepared, options) {
  const index = buildFeatureIndex(prepared);
  return { prepared, index, scores: prepared.map((page) => scoreFromIndex(page, prepared.length, index, options)),
    thresholds: questPageScoreThresholds(options), recomputed: prepared.length, incremental: false };
}

function sameFeatures(a, b) {
  return a === b || Boolean(a && b && a.path === b.path && a.kind === b.kind && a.words === b.words
    && a.shingles.length === b.shingles.length && a.shingles.every((value, i) => value === b.shingles[i]));
}

function updateIndex(index, delta) {
  const changed = Float64Array.from(delta.keys()).sort();
  const hashes = new Float64Array(index.hashes.length + changed.length);
  const counts = new Uint32Array(hashes.length);
  let a = 0, b = 0, length = 0;
  const crossed = new Set();
  while (a < index.hashes.length || b < changed.length) {
    const old = index.hashes[a] ?? Infinity;
    const updated = changed[b] ?? Infinity;
    const key = Math.min(old, updated);
    const before = old === key ? index.counts[a++] : 0;
    const change = updated === key ? delta.get(changed[b++]) : 0;
    const after = before + change;
    if (!Number.isSafeInteger(after) || after < 0 || after > 0xffffffff) return null;
    if ((before === 1) !== (after === 1)) crossed.add(key);
    if (after > 0) { hashes[length] = key; counts[length] = after; length += 1; }
  }
  return { index: { hashes: hashes.subarray(0, length), counts: counts.subarray(0, length) }, crossed };
}

/**
 * Compute exact global quality for a complete ordered current cohort. Previous
 * state is internal, from an already verified builder-bound feature sidecar
 * (the sidecar reader must authenticate it). Crossing a frequency of one is
 * the only way an unchanged page's uniqueness can move, except crossing the
 * one-page cohort rule. No score is reused for a changed feature set.
 */
function scoreQuestPageDelta(prepared, previous, options = {}) {
  const thresholds = questPageScoreThresholds(options);
  if (!previous || !Array.isArray(previous.prepared) || !Array.isArray(previous.scores)
    || previous.prepared.length !== previous.scores.length
    || previous.thresholds?.minWords !== thresholds.minWords
    || previous.thresholds?.minDistinctRatio !== thresholds.minDistinctRatio
    || !(previous.index?.hashes instanceof Float64Array) || !(previous.index?.counts instanceof Uint32Array)
    || previous.index.hashes.length !== previous.index.counts.length) return full(prepared, options);
  const old = new Map(previous.prepared.map((page, i) => [page.path, { page, score: previous.scores[i] }]));
  const current = new Map(prepared.map((page) => [page.path, page]));
  if (old.size !== previous.prepared.length || current.size !== prepared.length) return full(prepared, options);
  const delta = new Map();
  const changed = new Set();
  const charge = (features, direction) => {
    for (const shingle of features) {
      const value = (delta.get(shingle) || 0) + direction;
      if (value) delta.set(shingle, value);
      else delta.delete(shingle);
      if (delta.size > MAX_DELTA_SHINGLES) return false;
    }
    return true;
  };
  for (const [path, entry] of old) {
    if (!sameFeatures(entry.page, current.get(path))) {
      changed.add(path);
      if (!charge(entry.page.shingles, -1)) return full(prepared, options);
    }
  }
  for (const [path, page] of current) {
    if (!sameFeatures(old.get(path)?.page, page)) {
      changed.add(path);
      if (!charge(page.shingles, 1)) return full(prepared, options);
    }
  }
  const updated = updateIndex(previous.index, delta);
  if (!updated) return full(prepared, options);
  const thresholdCrossed = (previous.prepared.length < 2) !== (prepared.length < 2);
  let recomputed = 0;
  const scores = prepared.map((page) => {
    const entry = old.get(page.path);
    if (!thresholdCrossed && !changed.has(page.path) && entry?.score
      && !page.shingles.some((shingle) => updated.crossed.has(shingle))) return entry.score;
    recomputed += 1;
    return scoreFromIndex(page, prepared.length, updated.index, options);
  });
  return { prepared, index: updated.index, scores, thresholds, recomputed, incremental: true };
}

module.exports = { scoreQuestPageDelta };
