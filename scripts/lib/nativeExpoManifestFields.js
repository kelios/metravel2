'use strict'
const { parseExpression } = require('@babel/parser')

function nativeExpoManifestFields(source) {
  // Expo serializes the config as a JS string inside its manifest getter.
  // Parse just that literal, leaving ordinary owner/version properties alone.
  const getters = /\bget\s+manifest\s*\(\s*\)\s*\{\s*return\s*("(?:[^"\\]|\\[\s\S])*"|'(?:[^'\\]|\\[\s\S])*')/g
  const fields = new Set()
  for (const [, literal] of source.matchAll(getters)) {
    try {
      const { value } = parseExpression(literal)
      const manifest = JSON.parse(value)
      if (!manifest || typeof manifest !== 'object') continue
      if (Object.hasOwn(manifest, 'version')) fields.add('version')
      if (Object.hasOwn(manifest, 'owner')) fields.add('owner')
      if (manifest.ios && Object.hasOwn(manifest.ios, 'buildNumber')) fields.add('ios.buildNumber')
      if (manifest.android && Object.hasOwn(manifest.android, 'versionCode')) fields.add('android.versionCode')
    } catch {
      // An unrelated getter can return a string that is not JSON.
    }
  }
  return [...fields]
}

module.exports = { nativeExpoManifestFields }
