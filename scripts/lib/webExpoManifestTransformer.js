'use strict'

const expoTransformer = require('@expo/metro-config/build/transform-worker/transform-worker')

const EXPO_WEB_CONSTANTS = /(?:^|[/\\])node_modules[/\\]expo-constants[/\\]build[/\\]ExponentConstants\.web\.js$/
const MANIFEST_EXPRESSION = 'process.env.APP_MANIFEST'

function webManifest(projectRoot) {
  const override = process.env.APP_MANIFEST
  let config
  if (override) {
    try {
      config = JSON.parse(override)
    } catch {
      throw new Error('APP_MANIFEST must contain a JSON object')
    }
    if (!config || typeof config !== 'object' || Array.isArray(config)) {
      throw new Error('APP_MANIFEST must contain a JSON object')
    }
  } else {
    config = require('expo/config').getConfig(projectRoot, {
      isPublicConfig: true,
      skipSDKVersionRequirement: true,
    }).exp
  }
  return {
    sdkVersion: config.sdkVersion,
    scheme: config.scheme,
    extra: config.extra?.router ? { router: config.extra.router } : undefined,
  }
}

function transform(config, projectRoot, filename, data, options) {
  if (options.platform !== 'web' || options.customTransformOptions?.dom || !EXPO_WEB_CONSTANTS.test(filename)) {
    return expoTransformer.transform(config, projectRoot, filename, data, options)
  }

  // Project the manifest before either Expo compiler inlines it. Keep the
  // original module path and runtime to preserve the existing chunk graph.
  const source = data.toString('utf8')
  const position = source.indexOf(MANIFEST_EXPRESSION)
  if (position < 0 || position !== source.lastIndexOf(MANIFEST_EXPRESSION)) {
    throw new Error('Expo Constants web manifest expression changed; review the web manifest projection')
  }
  const literal = JSON.stringify(JSON.stringify(webManifest(projectRoot)))
  const projected = Buffer.from(source.replace(MANIFEST_EXPRESSION, () => literal))
  return expoTransformer.transform(config, projectRoot, filename, projected, options)
}

module.exports = { ...expoTransformer, transform }
