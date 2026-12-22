const { applyWebBuildMinifier } = require('../../scripts/lib/webMinifierConfig')

describe('web minifier utf-8 (#2089)', () => {
  const transformer = {
    minifierConfig: {
      compress: { drop_console: true },
      output: { comments: false },
    },
  }

  it('leaves native and dev minifier defaults alone', () => {
    expect(applyWebBuildMinifier(transformer, {})).toBe(transformer)
    expect(applyWebBuildMinifier(transformer, { EXPO_WEB_BUILD_MINIFY: 'false' })).toBe(transformer)
  })

  it('turns ascii_only off only for the web production minify', () => {
    const next = applyWebBuildMinifier(transformer, { EXPO_WEB_BUILD_MINIFY: 'true' })
    expect(next.minifierConfig.output.ascii_only).toBe(false)
    expect(next.minifierConfig.output.comments).toBe(false)
    expect(next.minifierConfig.compress).toEqual({ drop_console: true })
    expect(transformer.minifierConfig.output.ascii_only).toBeUndefined()
  })
})

describe('web production module names', () => {
  const env = { EXPO_WEB_BUILD_MINIFY: 'true', NODE_ENV: 'production', EXPO_ENV: 'prod' }
  const defaults = { minifierPath: 'metro-minify-terser' }
  const web = applyWebBuildMinifier(defaults, env)

  it('only adapts the stock web minifier and keeps the Metro config serializable', () => {
    expect(applyWebBuildMinifier(defaults, {})).toBe(defaults)
    expect(applyWebBuildMinifier({ minifierPath: 'custom' }, env).minifierPath).toBe('custom')
    expect(web.minifierPath).toBe(require.resolve('../../scripts/lib/webStableMinifier'))
    expect(JSON.parse(JSON.stringify(web))).toEqual(web)
  })

  it('uses four passes only for stock production web and preserves Metro compression options', () => {
    const compress = Object.freeze({ reduce_funcs: false })
    const transformer = { ...defaults, minifierConfig: { compress } }
    expect(web.minifierConfig.compress).toEqual({ passes: 4 })
    expect(applyWebBuildMinifier(transformer, env).minifierConfig.compress).toEqual({ passes: 4, reduce_funcs: false })
    expect(applyWebBuildMinifier(transformer, {})).toBe(transformer)
    const custom = { ...transformer, minifierPath: 'custom' }
    expect(applyWebBuildMinifier(custom, env).minifierConfig.compress).toBe(compress)
  })

  it.each(['dev', 'production'])('preserves dev export compression when NODE_ENV=%s', NODE_ENV => {
    const compress = { reduce_funcs: false }
    const source = { ...defaults, minifierConfig: { compress } }
    const dev = applyWebBuildMinifier(source, { ...env, NODE_ENV, EXPO_ENV: 'dev' })
    expect(dev.minifierConfig.compress).toBe(compress)
    expect(dev.minifierConfig.output.ascii_only).toBe(false)
    expect(dev.minifierPath).toBe(web.minifierPath)
  })

  it.each([false, { passes: 1 }, { reduce_funcs: false, passes: 3 }])(
    'respects explicit compression settings %j',
    compress => {
      const source = { ...defaults, minifierConfig: { compress } }
      expect(applyWebBuildMinifier(source, env).minifierConfig.compress).toEqual(compress)
    },
  )

  it('keeps names stable across modules, preserving reserved identifiers, keys and source maps', async () => {
    const minify = require('../../scripts/lib/webStableMinifier')
    const run = (text: string, mangle: boolean) => minify({
      filename: 'module.js',
      code: 'function fn(reserved,local){return {original:local+reserved,text:"' + text + '"}}',
      config: { ...web.minifierConfig, compress: false, mangle },
      map: { version: 3, sources: ['input.js'], names: [], mappings: 'AAAA' },
      reserved: ['reserved'],
    })
    const left = await run('яяяяяяяяzzzzzzzzzzzzzz', true)
    const right = await run('яяяяяяяяaaaaaaaaaaaaaa', true)
    expect(left.code).toContain('fn(reserved,a)')
    expect(right.code).toContain('fn(reserved,a)')
    expect(left.code).toContain('original:a+reserved')
    expect(left.code).toContain('яяяяяяяя')
    expect(left.map.sources).toEqual(['module.js'])
    expect((await run('other', false)).code).toContain('fn(reserved,local)')
  })
})
