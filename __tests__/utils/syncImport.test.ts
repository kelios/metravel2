import { readSyncImport, startImport } from '@/utils/syncImport'

// #2465: Metro's web `import()` of a registered module carries it in `_result`.
const withResult = <T,>(result: unknown) => Object.assign(Promise.resolve(result as T), { _result: result })

describe('readSyncImport', () => {
  it('returns the module Metro already evaluated', () => {
    const module = { default: () => null }
    expect(readSyncImport(withResult<typeof module>(module))).toBe(module)
  })

  it('returns null while the chunk is still loading or outside Metro', () => {
    expect(readSyncImport(withResult<object>(new Promise(() => {})))).toBeNull()
    expect(readSyncImport(Promise.resolve({ default: 1 }))).toBeNull()
    expect(readSyncImport(withResult<object>(undefined))).toBeNull()
  })
})

describe('startImport (#3846)', () => {
  it('hands over the sync module and a real promise for a bare thenable', async () => {
    const module = { default: 1 }
    // Metro web prod: a thenable with only `.then` and the module in `_result`.
    const bare = { _result: module, then: (resolve: (value: typeof module) => void) => resolve(module) }
    const [ready, pending] = startImport(bare as unknown as Promise<typeof module>)
    expect(ready).toBe(module)
    expect(pending).toBeInstanceOf(Promise)
    await expect(pending.finally(() => undefined)).resolves.toBe(module)
  })

  it('keeps a native promise as is and reports no sync module while loading', () => {
    const native = Promise.resolve({ default: 2 })
    expect(startImport(native)).toEqual([null, native])
  })
})
