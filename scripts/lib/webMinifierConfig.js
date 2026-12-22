/**
 * Web production minify keeps UTF-8 in locale bundles (#2089).
 * Metro/terser default `ascii_only` rewrites Cyrillic as `\uXXXX` and
 * almost doubles the raw size of be/uk packs. Native builds do not set
 * EXPO_WEB_BUILD_MINIFY, so they keep Metro's own minifier defaults.
 */
function applyWebBuildMinifier(transformer, env = process.env) {
  const next = transformer || {}
  if (env.EXPO_WEB_BUILD_MINIFY !== 'true') return next
  const minifierConfig = next.minifierConfig || {}
  const stockTerser = next.minifierPath === 'metro-minify-terser'
  // Repeat the same safe Terser transformations to a deeper fixed point (#5275).
  // Explicit Metro overrides, native builds, and dev exports remain unchanged.
  // Expo export sets NODE_ENV=production even for build-dev.sh (EXPO_ENV=dev).
  const production = env.NODE_ENV === 'production' && env.EXPO_ENV !== 'dev'
  return {
    ...next,
    ...(stockTerser ? { minifierPath: require.resolve('./webStableMinifier') } : {}),
    minifierConfig: {
      ...minifierConfig,
      ...(stockTerser && production && minifierConfig.compress !== false
        ? { compress: { passes: 4, ...minifierConfig.compress } } : {}),
      output: {
        ...(minifierConfig.output || {}),
        ascii_only: false,
      },
    },
  }
}

module.exports = { applyWebBuildMinifier }
