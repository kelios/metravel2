/** @jest-environment node */
import fs from 'node:fs'
import path from 'node:path'
import ts from 'typescript'

const ROOT = path.resolve(__dirname, '../..')
const file = (name: string) => path.join(ROOT, 'hooks', name)
const load = (name: string) => fs.readFileSync(file(name), 'utf8')

it('retains the web factory path and resolves explicit iOS/Android entries with the installed Metro resolver', () => {
  const metro = require('metro-resolver')
  const config = require(path.join(ROOT, 'metro.config.js'))
  const context = {
    originModulePath: file('useTravelDetailsNavigation.ts'),
    // Installed Metro defaults to a native fallback even for web, so a
    // .native.ts sibling would steal the accepted default web factory.
    preferNativePlatform: true,
    sourceExts: config.resolver.sourceExts,
    assetExts: new Set(config.resolver.assetExts),
    allowHaste: false,
    disableHierarchicalLookup: false,
    nodeModulesPaths: [],
    mainFields: config.resolver.resolverMainFields,
    unstable_enablePackageExports: false,
    fileSystemLookup(p: string) {
      try {
        return { exists: true, type: fs.statSync(p).isDirectory() ? 'd' : 'f', realPath: fs.realpathSync(p) }
      } catch { return { exists: false } }
    },
    doesFileExist: fs.existsSync,
    getPackage: () => null,
    getPackageForModule: () => null,
    resolveAsset: () => null,
    getHasteModulePath: () => null,
    getHastePackagePath: () => null,
    resolveRequest: metro.resolve,
    dev: false,
    customResolverOptions: { environment: 'client' },
  }
  for (const [platform, expected] of [['web', 'useScrollNavigation.ts'], ['ios', 'useScrollNavigation.ios.ts'], ['android', 'useScrollNavigation.android.ts']]) {
    const result = config.resolver.resolveRequest(context, './useScrollNavigation', platform)
    expect(result).toEqual({ type: 'sourceFile', filePath: fs.realpathSync(file(expected)) })
  }
})

it('has no native geometry in the web factory and no runtime DOM dependency from native', () => {
  const web = load('useScrollNavigation.ts')
  const native = load('useScrollNavigationNative.ts')
  expect(web).not.toMatch(/measureLayout|getNativeScrollRef|useScrollNavigationNative/)
  const emitted = ts.transpileModule(native, { compilerOptions: { module: ts.ModuleKind.ESNext, removeComments: true } }).outputText
  expect(emitted).not.toMatch(/webSectionScrollAdapter|sectionScrollOffset|\bwindow\b|\bdocument\b/)
  expect(emitted).not.toMatch(/(?:from|require\()\s*['"]\.\/useScrollNavigation['"]/)
  // The anchors are the same public ordered set on both platforms.
  const keys = (value: string) => value.match(/const SECTION_KEYS = \[([\s\S]*?)\] as const/)?.[1]
  expect(keys(web)).toBeTruthy()
  expect(keys(native)).toBe(keys(web))
})
