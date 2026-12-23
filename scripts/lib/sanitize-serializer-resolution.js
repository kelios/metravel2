'use strict';

const fs = require('node:fs');
const { createRequire } = require('node:module');

/** Resolve from the actual installed sanitizer dependency chain, not Yarn's hoisting layout. */
function resolveSanitizeSerializer(from) {
  const sanitizer = createRequire(from).resolve('sanitize-html');
  const parser = createRequire(sanitizer).resolve('htmlparser2');
  const utils = createRequire(parser).resolve('domutils');
  const serializer = createRequire(utils).resolve('dom-serializer');
  const escape = createRequire(serializer).resolve('entities/escape');
  return { serializer, escape };
}

/** Metro may report a symlinked worktree path; compare the exact real source file. */
function isSanitizeSerializerOrigin(origin, serializer) {
  if (!origin) return false;
  try { return fs.realpathSync(origin) === fs.realpathSync(serializer); } catch { return false; }
}

module.exports = { resolveSanitizeSerializer, isSanitizeSerializerOrigin };
