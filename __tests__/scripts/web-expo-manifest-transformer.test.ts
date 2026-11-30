import fs from 'node:fs'
import path from 'node:path'
import { makeTempDir, removeDir } from './cli-test-utils'

const { unstable_transformerPath } = require('expo/metro-config')
const upstream = require('@expo/metro-config/build/transform-worker/transform-worker')
const worker = require('../../scripts/lib/webExpoManifestTransformer')
const webConstants = 'node_modules/expo-constants/build/ExponentConstants.web.js'
const source = fs.readFileSync(path.join(process.cwd(), webConstants))
const config = {}

describe('Expo Constants web manifest transform', () => {
  const originalOverride = process.env.APP_MANIFEST

  afterEach(() => {
    if (originalOverride === undefined) delete process.env.APP_MANIFEST
    else process.env.APP_MANIFEST = originalOverride
    jest.restoreAllMocks()
  })

  function inlinedManifest(output: Buffer) {
    const literal = output.toString().match(/get manifest\s*\(\)\s*\{[\s\S]*?return ("(?:[^"\\]|\\.)*")/)?.[1]
    if (!literal) throw new Error('Web manifest literal absent')
    return JSON.parse(JSON.parse(literal))
  }

  it('wraps the transform worker selected by the installed Expo SDK', () => {
    expect(require.resolve('@expo/metro-config/build/transform-worker/transform-worker'))
      .toBe(unstable_transformerPath)
  })

  it('keeps router inputs and delegates the same source path and options after projection', () => {
    const transform = jest.spyOn(upstream, 'transform').mockImplementation(() => ({}))
    const inputs = {
      sdkVersion: '58.0.0',
      scheme: 'metravel',
      version: '2.3.4',
      ios: { buildNumber: '20' },
      android: { versionCode: 30 },
      owner: 'test-owner',
      extra: {
        router: { origin: 'https://example.test', notFound: false },
        eas: { projectId: 'test-project' },
      },
    }
    const root = process.cwd()
    const options = { platform: 'web', customTransformOptions: { environment: 'node' } }
    process.env.APP_MANIFEST = JSON.stringify(inputs)
    worker.transform(config, root, webConstants, source, options)

    expect(transform).toHaveBeenCalledTimes(1)
    const [, , , output] = transform.mock.calls[0] as [unknown, unknown, unknown, Buffer]
    expect(inlinedManifest(output)).toEqual({
      sdkVersion: inputs.sdkVersion,
      scheme: inputs.scheme,
      extra: { router: inputs.extra.router },
    })
    expect(transform).toHaveBeenLastCalledWith(config, root, webConstants, output, options)
    expect(output.toString()).not.toContain('process.env.APP_MANIFEST')
    expect(JSON.parse(process.env.APP_MANIFEST)).toEqual(inputs)

    process.env.APP_MANIFEST = JSON.stringify({ ...inputs, version: '2.3.5' })
    worker.transform(config, root, webConstants, source, options)
    expect(transform).toHaveBeenLastCalledWith(config, root, webConstants, output, options)
  })

  it('uses the computed public config when there is no explicit override', () => {
    delete process.env.APP_MANIFEST
    const root = makeTempDir('web-expo-manifest-', { root: path.join(process.cwd(), '.codex-temp') })
    const transform = jest.spyOn(upstream, 'transform').mockImplementation(() => ({}))
    try {
      fs.writeFileSync(path.join(root, 'package.json'), JSON.stringify({ name: 'fixture', version: '1.0.0' }))
      fs.writeFileSync(path.join(root, 'app.json'), JSON.stringify({
        expo: { name: 'Fixture', slug: 'fixture', scheme: 'fixture', version: '9.9.9' },
      }))
      worker.transform(config, root, webConstants, source, { platform: 'web' })
      const [, , , output] = transform.mock.calls[0] as [unknown, unknown, unknown, Buffer]
      expect(inlinedManifest(output)).toMatchObject({ scheme: 'fixture' })
      expect(output.toString()).not.toContain('9.9.9')
    } finally { removeDir(root) }
  })

  it.each([
    ['iOS', webConstants, { platform: 'ios' }],
    ['Android', webConstants, { platform: 'android' }],
    ['native DOM', webConstants, { platform: 'web', customTransformOptions: { dom: 'true' } }],
    ['unrelated web modules', 'utils/index.ts', { platform: 'web' }],
  ])('delegates %s with the original input', (_target, filename, options) => {
    const transform = jest.spyOn(upstream, 'transform').mockImplementation(() => ({}))
    worker.transform(config, process.cwd(), filename, source, options)
    expect(transform).toHaveBeenCalledWith(config, process.cwd(), filename, source, options)
  })

  it('fails a target whose upstream manifest expression changes', () => {
    expect(() => worker.transform(config, process.cwd(), webConstants, Buffer.from('export default {}'), { platform: 'web' }))
      .toThrow('Expo Constants web manifest expression changed')
  })
})
