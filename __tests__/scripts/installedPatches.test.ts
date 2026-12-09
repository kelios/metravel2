import fs from 'node:fs'
import path from 'node:path'
import { makeTempDir, removeDir, runCli, writeTextFile } from './cli-test-utils'

const { findUnappliedPatches } = require('@/scripts/lib/installedPatches')
const file = 'patches/@scope+fixture+1.0.0.patch'
const patch = `diff --git a/node_modules/@scope/fixture/main.js b/node_modules/@scope/fixture/main.js
--- a/node_modules/@scope/fixture/main.js
+++ b/node_modules/@scope/fixture/main.js
@@ -1,3 +1,3 @@
 before
-old
+new
 after
diff --git a/node_modules/@scope/fixture/added.js b/node_modules/@scope/fixture/added.js
new file mode 100644
--- /dev/null
+++ b/node_modules/@scope/fixture/added.js
@@ -0,0 +1 @@
+added
`

describe('installed dependency patches', () => {
  let root: string, modules: string, pkg: string
  beforeEach(() => {
    root = makeTempDir('installed-patches-')
    modules = path.join(root, 'shared/node_modules')
    pkg = path.join(modules, '@scope/fixture')
    expect(runCli('env', ['-i', `PATH=${process.env.PATH}`, 'git', 'init', '-q'], { cwd: root }).status).toBe(0)
    fs.mkdirSync(pkg, { recursive: true })
    fs.symlinkSync(modules, path.join(root, 'node_modules'), 'dir')
    writeTextFile(path.join(root, file), patch)
    writeTextFile(path.join(root, 'package.json'), '{"dependencies":{"@scope/fixture":"^1.0.0"}}')
    writeTextFile(path.join(root, 'yarn.lock'), '"@scope/fixture@^1.0.0":\n  version "1.1.0"\n')
    writeTextFile(path.join(pkg, 'package.json'), '{"version":"1.1.0"}')
    writeTextFile(path.join(pkg, 'main.js'), 'before\nnew\nafter\n')
    writeTextFile(path.join(pkg, 'added.js'), 'added\n')
    expect(runCli('env', ['-i', `PATH=${process.env.PATH}`, 'git', 'add', file], { cwd: root }).status).toBe(0)
  })
  afterEach(() => removeDir(root))

  it('accepts applied hunks on the locked version, including compatible patch-package version drift', () => {
    expect(findUnappliedPatches(root)).toEqual([])
    expect(findUnappliedPatches(path.relative(process.cwd(), root))).toEqual([])
  })

  it('uses the direct dependency descriptor when a different version is locked for another consumer', () => {
    fs.appendFileSync(path.join(root, 'yarn.lock'), '"@scope/fixture@^2.0.0":\n  version "2.0.0"\n')
    writeTextFile(path.join(pkg, 'package.json'), '{"version":"2.0.0"}')
    expect(findUnappliedPatches(root)).toEqual([expect.objectContaining({ reason: expect.stringContaining('в yarn.lock — 1.1.0,') })])
  })

  it('distinguishes a hoisted transitive version from another locked copy', () => {
    writeTextFile(path.join(root, 'package.json'), JSON.stringify({
      name: 'fixture', version: '1.0.0', dependencies: { a: '1.0.0', b: '1.0.0', c: '1.0.0' },
    }))
    const parents = ['a', 'b', 'c'].map((name) =>
      `${name}@1.0.0:\n  version "1.0.0"\n  resolved "https://example.invalid/${name}.tgz"\n  dependencies:\n    "@scope/fixture" "${name === 'c' ? '2.0.0' : '1.1.0'}"\n`,
    )
    const children = ['1.1.0', '2.0.0'].map((version) =>
      `"@scope/fixture@${version}":\n  version "${version}"\n  resolved "https://example.invalid/fixture-${version}.tgz"\n`,
    )
    writeTextFile(path.join(root, 'yarn.lock'), [...parents, ...children].join('\n'))
    expect(findUnappliedPatches(root)).toEqual([])
    writeTextFile(path.join(pkg, 'package.json'), '{"version":"2.0.0"}')
    expect(findUnappliedPatches(root)).toEqual([expect.objectContaining({ reason: expect.stringContaining('в yarn.lock — 1.1.0,') })])
  })

  it.each([
    ['main.js', 'before\nold\nafter\n'],
    ['added.js', 'from a different revision\n'],
    ['package.json', '{"version":"1.2.0"}'],
  ])('reports stale contents or version of %s through shared node_modules without changing them', (name, value) => {
    writeTextFile(path.join(pkg, name), value)
    expect(findUnappliedPatches(root)).toEqual([expect.objectContaining({ file, name: '@scope/fixture' })])
    expect(fs.readFileSync(path.join(pkg, name), 'utf8')).toBe(value)
  })

  it('reports a missing package and a missing tracked patch', () => {
    fs.unlinkSync(path.join(pkg, 'package.json'))
    expect(findUnappliedPatches(root)).toHaveLength(1)
    fs.unlinkSync(path.join(root, file))
    expect(findUnappliedPatches(root)).toHaveLength(1)
  })
})
