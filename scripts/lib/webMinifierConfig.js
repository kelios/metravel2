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
  // Expo export sets NODE_ENV=production even for build-dev.sh (EXPO_ENV=dev).
  const production = env.NODE_ENV === 'production' && env.EXPO_ENV !== 'dev'
  return {
    ...next,
    ...(stockTerser ? { minifierPath: require.resolve('./webStableMinifier') } : {}),
    minifierConfig: {
      ...minifierConfig,
      ...(stockTerser && production && minifierConfig.compress !== false
        ? { compress: { passes: 2, ...minifierConfig.compress } } : {}),
      output: {
        ...(minifierConfig.output || {}),
        ascii_only: false,
        // One spelling for identical literals across independently minified modules.
        // Preserve the actual text and let Terser escape embedded double quotes.
        ...(stockTerser && production ? { quote_style: 2 } : {}),
      },
    },
  }
}

module.exports = { applyWebBuildMinifier }
