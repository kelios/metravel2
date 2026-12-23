/** @jest-environment node */
import fs from 'node:fs'
import childProcess from 'node:child_process'
import { brotliCompressSync, constants } from 'node:zlib'
import { makeTempDir, removeDir } from './cli-test-utils'
import path from 'node:path'

const { meta, verifyMeasuredFiles, assertReplayLineage, assertMeasuredSourceBytes, assertStandaloneBytes, STANDALONE_SCRIPT, committedStandaloneBytes } = require('../../scripts/lib/granularNumericReleaseEvidence')
const { inspectFinalFactories, factoryFingerprint } = require('../../scripts/lib/granularNumericIdEvidence')

describe('stable numeric prepublication evidence', () => {
  it('binds exact dependency slots and counts, including legitimate independent worker copies', () => {
    const source = Buffer.from('__d(function(){},0,[1]);__d(function(){},1);')
    const result = inspectFinalFactories([source, Buffer.from('__d(function(){},1);')], [{ id: 0 }, { id: 1 }])
    expect(result).toEqual({ emittedFactoryCount: 3, uniqueFactoryCount: 2, factorySha256: factoryFingerprint([[[0,[1]],[1,[]]],[[1,[]]]]) })
    const regrouped = inspectFinalFactories([Buffer.from('__d(function(){},0,[1]);'),
      Buffer.from('__d(function(){},1);'), Buffer.from('__d(function(){},1);')], [{ id: 0 }, { id: 1 }])
    expect(regrouped.emittedFactoryCount).toBe(result.emittedFactoryCount)
    expect(regrouped.uniqueFactoryCount).toBe(result.uniqueFactoryCount)
    expect(regrouped.factorySha256).not.toBe(result.factorySha256)
    expect(() => inspectFinalFactories([Buffer.from('__d(function(){},0,[2]);')], [{ id: 0 }])).toThrow()
    expect(() => inspectFinalFactories([Buffer.from('__d(function(){},0);__d(function(){},0);')], [{ id: 0 }])).toThrow()
  })
  it('refuses a second JS read that changed before logical measurement even at the same byte length', () => {
    const source = '__d(function(){},0);'
    expect(() => assertMeasuredSourceBytes(source, Buffer.from(source))).not.toThrow()
    expect(() => assertMeasuredSourceBytes(source, Buffer.from('__d(function(){},1);'))).toThrow()
  })
  it('requires the known standalone public script to match exact tracked bytes', () => {
    const source = Buffer.from('/* synthetic public preload */')
    expect(() => assertStandaloneBytes(source, Buffer.from(source))).not.toThrow()
    expect(() => assertStandaloneBytes(source, Buffer.from('/* different public preload */'))).toThrow()
    expect(() => assertStandaloneBytes(Buffer.alloc(65537), Buffer.alloc(65537))).toThrow()
  })
  it('rejects a changed actual HEAD before reading any standalone blob', () => {
    const expected = 'a'.repeat(40)
    const git = jest.spyOn(childProcess,'execFileSync').mockReturnValue(Buffer.from('b'.repeat(40) + '\n'))
    try {
      expect(() => committedStandaloneBytes('/synthetic-root',expected)).toThrow()
      expect(git).toHaveBeenCalledTimes(1)
      expect(git).toHaveBeenCalledWith('git',['rev-parse','HEAD'],expect.any(Object))
    } finally { git.mockRestore() }
  })
  it('rejects rewriting or reordering the existing immutable ledger prefix', () => {
    const rows = [{ identity: 'b'.repeat(64), id: 0 }]
    const reference = { referenceSha256: 'digest', referenceSource: 'revision', rows }
    const ledger = { referenceSha256: 'digest', referenceSource: 'revision', baselineSize: 1,
      rows: [...rows, { identity: 'a'.repeat(64), id: 1 }], appendedCount: 1 }
    expect(() => assertReplayLineage(ledger, reference)).not.toThrow()
    expect(() => assertReplayLineage({ ...ledger, rows: [...ledger.rows].reverse() }, reference)).toThrow()
  })
  it('rejects changed or extra final JS and HTML in either client directory', () => {
    const root = fs.realpathSync(makeTempDir('stable-numeric-proof-'))
    const dist = path.join(root, 'dist'), stage = path.join(root, 'stage')
    const content = { '.build-source.json': Buffer.from('{}'), 'index.html': Buffer.from('<p>A</p>'),
      [STANDALONE_SCRIPT]: Buffer.from('/* exact public source */'),
      '_expo/static/js/web/entry.js': Buffer.from('__d(function(){},0);' + ' '.repeat(4000)) }
    const files = Object.fromEntries(Object.entries(content).map(([name, bytes]) => [name, meta(bytes)]))
    const source = content['_expo/static/js/web/entry.js']
    const compressed = brotliCompressSync(source,{ params: { [constants.BROTLI_PARAM_QUALITY]: 11 } })
    const alternate = brotliCompressSync(source,{ params: { [constants.BROTLI_PARAM_QUALITY]: 0 } })
    expect(alternate.length).toBeGreaterThan(compressed.length)
    const measuredJs = { 'entry.js': { brotli: compressed.length } }
    try {
      for (const dir of [dist,stage]) for (const [name, bytes] of Object.entries(content)) {
        const file = path.join(dir,name)
        fs.mkdirSync(path.dirname(file),{ recursive: true })
        fs.writeFileSync(file,bytes)
      }
      expect(verifyMeasuredFiles(files, dist, stage, measuredJs)).toEqual([content['_expo/static/js/web/entry.js']])
      fs.writeFileSync(path.join(stage,STANDALONE_SCRIPT), '/* different public source */')
      try {
        verifyMeasuredFiles(files,dist,stage,measuredJs)
        throw new Error('standalone change accepted')
      } catch (error) {
        expect(error).toMatchObject({ phase: 'CLIENT_BYTES' })
      }
      fs.writeFileSync(path.join(stage,STANDALONE_SCRIPT), content[STANDALONE_SCRIPT])
      fs.writeFileSync(path.join(stage,'index.html'), '<p>B</p>')
      expect(() => verifyMeasuredFiles(files,dist,stage,measuredJs)).toThrow()
      fs.writeFileSync(path.join(stage,'index.html'), content['index.html'])
      const copy = '_expo/static/js/web/entry.js.br'
      fs.writeFileSync(path.join(dist,copy), compressed)
      fs.writeFileSync(path.join(stage,copy), compressed)
      expect(verifyMeasuredFiles(files,dist,stage,measuredJs)).toEqual([content['_expo/static/js/web/entry.js']])
      fs.writeFileSync(path.join(stage,copy), brotliCompressSync(Buffer.from('__d(function(){},1);')))
      expect(() => verifyMeasuredFiles(files,dist,stage,measuredJs)).toThrow()
      fs.rmSync(path.join(stage,copy))
      expect(() => verifyMeasuredFiles(files,dist,stage,measuredJs)).toThrow()
      fs.writeFileSync(path.join(stage,copy), compressed)
      // Same decoded bytes and same encoding on both copies do not excuse
      // an encoding larger than the actual measured Brotli budget.
      fs.writeFileSync(path.join(dist,copy), alternate)
      fs.writeFileSync(path.join(stage,copy), alternate)
      expect(() => verifyMeasuredFiles(files,dist,stage,measuredJs)).toThrow()
      fs.writeFileSync(path.join(dist,copy), compressed)
      fs.writeFileSync(path.join(stage,copy), compressed)
      for (const extra of ['index.html.br','index.htm','page.shtml.gz','_expo/static/js/web/entry.js.gz','unknown-root.js',STANDALONE_SCRIPT + '.br']) {
        const unexpectedVariant = path.join(stage,extra)
        fs.writeFileSync(unexpectedVariant, '')
        expect(() => verifyMeasuredFiles(files,dist,stage,measuredJs)).toThrow()
        fs.rmSync(unexpectedVariant)
      }
      const unexpected = path.join(dist,'_expo/static/js/web/extra.js')
      fs.writeFileSync(unexpected, '')
      expect(() => verifyMeasuredFiles(files,dist,stage,measuredJs)).toThrow()
      fs.rmSync(unexpected)
      fs.symlinkSync(path.join(dist,'_expo'),path.join(stage,'linked-assets'),'dir')
      expect(() => verifyMeasuredFiles(files,dist,stage,measuredJs)).toThrow()
    } finally { removeDir(root) }
  })
})
