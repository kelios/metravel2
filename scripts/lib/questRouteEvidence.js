'use strict'

// Pure #5335 verifier. A hash binds bytes to a trusted caller's
// prior approval, not to the truth of a provider response or legal access.
const { createHash } = require('node:crypto')
const SNAP_M = 25
const LOOP_M = 50
const ROLES = new Set(['start', 'required', 'optional', 'final'])
const HASH = /^[a-f0-9]{64}$/
const record = value => value !== null && typeof value === 'object' && !Array.isArray(value)
const shape = (value, keys) => record(value) && Object.keys(value).length === keys.length
  && keys.every(key => Object.hasOwn(value, key))
const nonempty = value => typeof value === 'string' && value.length > 0 && value.trim() === value
const hash = bytes => createHash('sha256').update(bytes).digest('hex')
const positiveLimit = n => Number.isSafeInteger(n) && n > 0
const coord = (lat, lng) => typeof lat === 'number' && typeof lng === 'number'
  && Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180
const rad = n => n * Math.PI / 180
// Exact C43 utils/geoDistance.ts formula, coordinate order [lng, lat].
function distance(a, b) {
  const dLat = rad(b[1] - a[1]), dLng = rad(b[0] - a[0])
  const s1 = Math.sin(dLat / 2), s2 = Math.sin(dLng / 2)
  const h = Math.min(1, s1 * s1 + Math.cos(rad(a[1])) * Math.cos(rad(b[1])) * s2 * s2)
  return 2 * 6371000 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h))
}
const samePosition = (a, b) => a[1] === b[1]
  && (Math.abs(a[1]) === 90 || a[0] === b[0] || Math.abs(a[0] - b[0]) === 360)
const exactPair = (a, b) => a[0] === b[0] && a[1] === b[1]
const pair = value => Array.isArray(value) && value.length === 2 && coord(value[1], value[0])
const invalid = reason => ({ status: 'invalid', reason })
const unknown = reason => ({ status: 'unknown', reason })

// Limits are supplied by the caller; this module does
// not establish, raise or relax any project resource budget.
function prepareExpected(expected, limits) {
  if (!shape(limits, ['maxReceiptBytes', 'maxWaypoints', 'maxVertices'])
    || !Object.values(limits).every(positiveLimit)) return unknown('limits-unbound')
  if (!shape(expected, ['questId', 'sourceDigest', 'introDigest', 'variantId', 'mode', 'loop', 'points'])
    || !nonempty(expected.questId) || !nonempty(expected.variantId)
    || typeof expected.sourceDigest !== 'string' || expected.sourceDigest.length !== 64 || !HASH.test(expected.sourceDigest)
    || typeof expected.introDigest !== 'string' || expected.introDigest.length !== 64 || !HASH.test(expected.introDigest)
    || expected.mode !== 'foot' || typeof expected.loop !== 'boolean'
    || !Array.isArray(expected.points) || expected.points.length < 2) return unknown('expected-unbound')
  if (expected.points.length > limits.maxWaypoints) return invalid('waypoint-limit')
  const ids = new Set(), canonicalPoints = [], waypoints = []
  for (const [i, p] of expected.points.entries()) {
    if (!shape(p, ['id', 'role', 'lat', 'lng']) || !nonempty(p.id) || ids.has(p.id)
      || !ROLES.has(p.role) || (p.role === 'start' && i !== 0)
      || (p.role === 'final' && i !== expected.points.length - 1)
      || !coord(p.lat, p.lng) || (p.lat === 0 && p.lng === 0)) return invalid('waypoint-invalid')
    ids.add(p.id)
    const next = [p.lng, p.lat]
    // Distinct step identities at the same physical waypoint need separate
    // reviewed co-location semantics; a duplicated vertex cannot prove both.
    if (waypoints.length && samePosition(waypoints.at(-1), next)) return unknown('co-located-waypoints')
    waypoints.push(next)
    canonicalPoints.push({ id: p.id, role: p.role, lat: p.lat, lng: p.lng })
  }
  if (expected.loop && waypoints.length >= 3 && distance(waypoints[0], waypoints.at(-1)) > LOOP_M) {
    if (waypoints.length === limits.maxWaypoints) return invalid('waypoint-limit')
    waypoints.push([...waypoints[0]])
  }
  const fingerprint = hash(JSON.stringify({ questId: expected.questId, sourceDigest: expected.sourceDigest,
    introDigest: expected.introDigest, variantId: expected.variantId, mode: expected.mode,
    loop: expected.loop, points: canonicalPoints, waypoints }))
  return { status: 'prepared', fingerprint, waypoints }
}

// Endpoints are reserved for endpoints; interior waypoints must consume a
// strictly later interior vertex. Consecutive equal physical vertices cannot
// count more than once (including antimeridian and pole representations).
function bindOrdered(waypoints, raw) {
  // Validate ALL raw vertices before using any match, including unused tail
  // vertices. Find the first interior run and start of the final endpoint
  // run in one pass; no O(G) duplicate-track allocation.
  let runs = 0, firstInterior = 0, finalRun = 0
  for (let i = 0; i < raw.length; i++) {
    if (!pair(raw[i])) return false
    if (i === 0 || !samePosition(raw[i - 1], raw[i])) {
      runs++
      if (runs === 2) firstInterior = i
      finalRun = i
    }
  }
  if (runs < 2 || distance(raw[0], waypoints[0]) > SNAP_M
    || distance(raw[finalRun], waypoints.at(-1)) > SNAP_M
    || distance(raw.at(-1), waypoints.at(-1)) > SNAP_M) return false
  let waypoint = 1
  for (let i = firstInterior; i < finalRun && waypoint < waypoints.length - 1; i++) {
    if (samePosition(raw[i - 1], raw[i])) continue
    if (distance(raw[i], waypoints[waypoint]) <= SNAP_M) waypoint++
  }
  return waypoint === waypoints.length - 1
}

// approval is independently supplied by the trusted caller, not parsed from
// savedBytes. Its hash binds the entire raw receipt, including its response.
// This function has no way to establish provider/physical truth on its own.
function validateOrderedFootRouteEvidence(expected, savedBytes, approval, limits) {
  const prepared = prepareExpected(expected, limits)
  if (prepared.status !== 'prepared') return prepared
  if (savedBytes == null || approval == null) return unknown('receipt-unavailable')
  if (!shape(approval, ['receiptSha256']) || typeof approval.receiptSha256 !== 'string'
    || approval.receiptSha256.length !== 64 || !HASH.test(approval.receiptSha256)) return unknown('approval-unbound')
  if (!Buffer.isBuffer(savedBytes) || savedBytes.length > limits.maxReceiptBytes) return invalid('receipt-size-or-type')
  if (hash(savedBytes) !== approval.receiptSha256) return invalid('receipt-digest')
  let saved
  try {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(savedBytes)
    saved = JSON.parse(text)
    // Canonical compact JSON only: reject duplicate object keys, alternate
    // spellings and trailing bytes, even if a caller approved their digest.
    if (!Buffer.from(JSON.stringify(saved), 'utf8').equals(savedBytes)) return invalid('receipt-json')
  } catch { return invalid('receipt-json') }
  if (!shape(saved, ['schema', 'request', 'response']) || saved.schema !== 'quest-route-evidence-v1'
    || !shape(saved.request, ['fingerprint', 'transport_mode', 'points'])
    || saved.request.fingerprint !== prepared.fingerprint || saved.request.transport_mode !== 'foot'
    || !Array.isArray(saved.request.points) || saved.request.points.length !== prepared.waypoints.length
    || !saved.request.points.every((p, i) => pair(p) && exactPair(p, prepared.waypoints[i]))) return invalid('request-binding')
  return validateResponse(prepared, saved.response, limits)
}

// Live calls bind a response directly to the points just sent. This never
// interprets a saved receipt or supplies its own approval for one.
function validateLiveFootResponse(expected, status, response, limits) {
  const prepared = prepareExpected(expected, limits)
  if (prepared.status !== 'prepared') return prepared
  if (!record(response) || response.fallback_reason) return invalid('response-shape')
  const { provider, is_optimal, warnings, distance_m, geometry } = response
  return validateResponse(prepared, { status, provider, is_optimal, warnings, distance_m, geometry }, limits)
}

function validateResponse(prepared, r, limits) {
  if (!shape(r, ['status', 'provider', 'is_optimal', 'warnings', 'distance_m', 'geometry'])
    || r.status !== 200 || r.provider !== 'ors' || r.is_optimal !== true || !Array.isArray(r.warnings) || r.warnings.length !== 0
    || typeof r.distance_m !== 'number' || !Number.isFinite(r.distance_m) || r.distance_m <= 0
    || !Array.isArray(r.geometry) || r.geometry.length < 2 || r.geometry.length > limits.maxVertices) return invalid('response-shape')
  if (!bindOrdered(prepared.waypoints, r.geometry)) return invalid('ordered-geometry')
  return { status: 'verified-shape', fingerprint: prepared.fingerprint, distanceM: r.distance_m }
}

module.exports = { prepareExpected, validateOrderedFootRouteEvidence, validateLiveFootResponse }
