/** @jest-environment node */
export {}
const r = require('../../scripts/lib/reviewedNumericV29RuntimeBinding')
const { makeTempDir, removeDir } = require('./cli-test-utils')
const sha = (c: string) => c.repeat(64)
describe('V29 successor actual current backend binding shape', () => {
  const value = { schema: 'reviewed-v29-successor-current-backend-helper-v1', backend_sha: r.BE_SHA,
    backend_tree: r.BE_TREE, actual_server_head: r.BE_SHA, tracked_artifact: r.HELPER_PATH,
    tracked_helper_sha256: r.HELPER_SHA256, server_helper_sha256: r.HELPER_SHA256,
    observed_at: '2026-12-31T01:00:00Z', remote_master_sha: r.BE_SHA, backend_terminal_sha256: sha('a'),
    tracked_command_sha256: sha('b'), actual_server_command_sha256: sha('c') }
  const check = (v: typeof value) => r.validateBackendTracking(v, '2026-12-31T00:55:00Z', '2026-12-31T01:05:00Z')
  it('pins real current backend 5387 with both independently observed helper hashes', () => {
    expect(() => check(value)).not.toThrow()
    const olderBackendSha = '3a4ffda96a7688fff7e0e24befd0112a6ecdfd5c'
    for (const override of [{ actual_server_head: olderBackendSha },
      { backend_tree: 'a'.repeat(40) }, { server_helper_sha256: sha('d') }, { remote_master_sha: 'a'.repeat(40) },
      { observed_at: '2026-12-31T01:06:00Z' }, { actual_server_command_sha256: value.tracked_command_sha256 }]) {
      expect(() => check({...value, ...override})).toThrow()
    }
  })
})

describe('raw evidence and transfer negative fixtures', () => {
  const crypto = require('node:crypto')
  const digest = (raw: Buffer) => crypto.createHash('sha256').update(raw).digest('hex')
  it('pins original raw bytes, rejecting normalized or tampered JSON and oversized input', () => {
    const raw = Buffer.from('{"b":2,"a":1}\n')
    expect(r.verifySealedJson(raw, digest(raw))).toEqual({ b: 2, a: 1 })
    expect(() => r.verifySealedJson(Buffer.from('{"a":1,"b":2}'), digest(raw))).toThrow()
    expect(() => r.verifySealedJson(raw, digest(raw), raw.length - 1)).toThrow()
    expect(() => r.verifySealedJson(Buffer.alloc(0), digest(Buffer.alloc(0)))).toThrow()
  })
  const metadata = (ino: number) => ({ dev: 1, ino, uid: 501, gid: 20, mode: 0o100600, links: 1,
    size: 12, mtime_ms: 1, ctime_ms: 2 })
  const row = { path: 'archives/item', sha256: sha('a'), source_metadata: metadata(1), destination_metadata: metadata(2) }
  const scope = { schema: 'reviewed-v29-successor-historical-transfer-v1', source_root: '/fixture/old',
    destination_root: '/fixture/new', files: [row], source_untouched: true,
    independent_review_sha256: sha('b'), object_transfer_sha256: sha('c') }
  const allowed = [{ path: row.path, sha256: row.sha256 }]
  const validate = (v = scope) => r.validateTransferScope(v, v.source_root, v.destination_root, allowed)
  it('rejects path traversal, unapproved file, root nesting, old inode reuse, mode mismatch and file/total cap', () => {
    expect(() => validate()).not.toThrow()
    for (const change of [{ path: '../escape' }, { path: '/absolute' }, { path: 'archives\\escape' }, { path: 'other' },
      { destination_metadata: { ...row.destination_metadata, ino: 1 } },
      { destination_metadata: { ...row.destination_metadata, mode: 0o100644 } },
      { destination_metadata: { ...row.destination_metadata, links: 2 } },
      { source_metadata: { ...row.source_metadata, size: 1024 ** 3 + 1 }, destination_metadata: { ...row.destination_metadata, size: 1024 ** 3 + 1 } }]) {
      expect(() => validate({ ...scope, files: [{ ...row, ...change }] })).toThrow()
    }
    expect(() => validate({ ...scope, destination_root: '/fixture/old/nested' })).toThrow()
    const files = Array.from({length: 25}, (_, i) => ({ ...row, path: 'archive/'+String(i).padStart(2, '0'),
      source_metadata: { ...row.source_metadata, size: 1024 ** 3 }, destination_metadata: { ...row.destination_metadata, size: 1024 ** 3 } }))
    expect(() => r.validateTransferScope({ ...scope, files }, scope.source_root, scope.destination_root,
      files.map(f => ({ path: f.path, sha256: f.sha256 })))).toThrow()
  })
  it('refuses symlink evidence even if it points to matching bytes', () => {
    const fs = require('node:fs'), path = require('node:path')
    const root = fs.realpathSync(makeTempDir('v29-raw-fixture-'))
    try {
      const raw = Buffer.from('fixture')
      fs.writeFileSync(path.join(root, 'target'), raw, { mode: 0o600 })
      fs.symlinkSync('target', path.join(root, digest(raw)))
      expect(() => r.readRawEvidence(root, digest(raw))).toThrow()
    } finally { removeDir(root) }
  })
})

describe('exact object transfer and native closure contract', () => {
  const meta = (ino: number) => ({ dev: 1, ino, uid: 501, gid: 20, mode: 0o100444, links: 1,
    size: 12, mtime_ms: 1, ctime_ms: 2 })
  const object = { path: 'ab/' + 'c'.repeat(38), sha256: sha('a'), source_metadata: meta(1), destination_metadata: meta(2) }
  const scope = { schema: 'reviewed-v29-successor-exact-object-transfer-v1',
    source_common_git_dir: '/fixture/old/.git', destination_common_git_dir: '/fixture/new/.git',
    baseline_object_ids: ['1'.repeat(40)], transferred_object_ids: ['2'.repeat(40)],
    files: [object], independent_review_sha256: sha('b') }
  it('pins exact object IDs and files, rejects unknown paths, overlap, nested roots, metadata change', () => {
    expect(() => r.validateObjectTransferScope(scope, scope)).not.toThrow()
    for (const change of [{ files: [{ ...object, path: 'info/alternates' }] },
      { files: [{ ...object, path: 'pack/pack-'+'c'.repeat(40)+'.promisor' }] },
      { transferred_object_ids: scope.baseline_object_ids }, { destination_common_git_dir: scope.source_common_git_dir + '/nested' },
      { files: [{ ...object, destination_metadata: { ...object.destination_metadata, ino: 1 } }] }]) {
      const fixture = { ...scope, ...change }
      expect(() => r.validateObjectTransferScope(fixture, fixture)).toThrow()
    }
    expect(() => r.validateObjectTransferScope({ ...scope, files: [{ ...object, sha256: sha('c') }] }, scope)).toThrow()
  })
  it('rejects forged caller Git callbacks before consuming any raw proof', () => {
    const fake = { call: jest.fn(), finalCheck: jest.fn() }
    expect(() => r.verifyNativeObjectClosure(fake, Buffer.alloc(0), sha('a'), Buffer.alloc(0), sha('b'), {})).toThrow()
    expect(fake.call).not.toHaveBeenCalled()
  })
})

describe('physical object layout is exactly admitted, not merely logical IDs', () => {
  const a = 'a'.repeat(40), b = 'b'.repeat(40)
  const rows = [{ path: 'pack/pack-'+'c'.repeat(40)+'.pack' }]
  const current = [...rows, { path: b.slice(0,2)+'/'+b.slice(2) }]
  it('admits only baseline plus protected final/owner/verified prior reachable IDs, rejects an unrelated commit/object', () => {
    const final = 'd'.repeat(40), owner = 'e'.repeat(40), prior = 'f'.repeat(40), unrelated = '1'.repeat(40)
    const initialAbandonedPriorSha = '9a52682b5fa88a0bd0fb494f11b5d4da4abe97b3'
    const revisedAbandonedPriorSha = '693dfc5af915853eeda0ab4d2d4460db4055dca6'
    const abandonedFinalSha = 'b86981b3a45301a8294f4a16b067ce7f291f9d27'
    const portabilityAbandonedPriorSha = 'fd8351f664dde9857e3b6a7d7e48bd4191ad239a'
    const portabilityAbandonedFinalSha = 'c6225df08374c33d99d37107fd67d4ac369cf7aa'
    const secretguardAbandonedPriorSha = 'd1a0cbef757a6d05322dcc2db2fa8b0874a1b3f9'
    const secretguardAbandonedFinalSha = 'c49af07af6c7d92c967639ead00fe648e94c9fe3'
    const governanceAbandonedPriorSha = '25ac1497a54a8d219a7b28959afd22da4dae9f39'
    const governanceAbandonedFinalSha = 'dcb6c0d389bfe81585051d05033ae071cf16b2df'
    const nativeCompatAbandonedPriorSha = 'e3214e167aa94b0598b5d1a8eca0316aded66604'
    const nativeCompatAbandonedFinalSha = '2b581eb5c38942c9482c5a4b73b175fc6c541a3d'
    const fastCacheAbandonedPriorSha = '741d1f7bc5ba675863b013b74865efb912a8e6e9'
    const fastCacheAbandonedFinalSha = '9bb2c9486f9e3ad370324911dc1bf5315825a043'
    const bundleContextAbandonedPriorSha = 'a71e281c006e2e22ea906cecb8ceb48163a5878a'
    const bundleContextAbandonedFinalSha = 'a4837f2899ce3c08e3f4e5e3349e292f2cf99d2c'
    const deployRaceAbandonedPriorSha = '64d9a39a2026162cbe0aca20fbdde44b8d2fc2ff'
    const deployRaceAbandonedFinalSha = 'e1603bed8c287430040b519532274534974ddd1d'
    const bookFontsAbandonedPriorSha = '4f1a9a6dd575ba53c0e97526d4b72714b9da2ed9'
    const bookFontsAbandonedFinalSha = 'b3810af3c0bea29d8c9ea691198b2586d408a016'
    const mapLockAbandonedPriorSha = 'd153de9a050878d59f8c23502815f6bcf1eae2c5'
    const abandonedShas = [initialAbandonedPriorSha, revisedAbandonedPriorSha, abandonedFinalSha,
      portabilityAbandonedPriorSha, portabilityAbandonedFinalSha,
      secretguardAbandonedPriorSha, secretguardAbandonedFinalSha,
      governanceAbandonedPriorSha, governanceAbandonedFinalSha,
      nativeCompatAbandonedPriorSha, nativeCompatAbandonedFinalSha,
      fastCacheAbandonedPriorSha, fastCacheAbandonedFinalSha,
      bundleContextAbandonedPriorSha, bundleContextAbandonedFinalSha,
      deployRaceAbandonedPriorSha, deployRaceAbandonedFinalSha,
      bookFontsAbandonedPriorSha, bookFontsAbandonedFinalSha, mapLockAbandonedPriorSha]
    const reachable = [final, owner, prior, ...abandonedShas]
    expect(() => r.validateReachableObjectIds([a], reachable, [a, ...reachable])).not.toThrow()
    expect(() => r.validateReachableObjectIds([a], reachable, [a, ...reachable, unrelated])).toThrow()
    for (const missing of [prior, ...abandonedShas]) {
      expect(() => r.validateReachableObjectIds([a], reachable.filter(sha => sha !== missing), [a, ...reachable])).toThrow()
    }
  })
  it('rejects duplicate or unrelated physical pack despite same logical IDs', () => {
    expect(() => r.validatePhysicalObjectPaths(rows, [a], [a,b], current)).not.toThrow()
    expect(() => r.validatePhysicalObjectPaths(rows, [a], [a,b], [...current, {path:'pack/pack-'+'d'.repeat(40)+'.pack'}])).toThrow()
    expect(() => r.validatePhysicalObjectPaths(rows, [a], [a,b], [...current, {path:'11/'+'1'.repeat(38)}])).toThrow()
    expect(() => r.validatePhysicalObjectPaths(rows, [a], [b], current)).toThrow()
  })
})

describe('forward object baseline is only the exact branded predecessor transform (pure shape fixture)', () => {
  const emptyTreeSha = '4b825dc642cb6eb9a060e54bf8d69288fbee4904', packed = 'a'.repeat(40), added = 'b'.repeat(40), extra = 'c'.repeat(40)
  const objPath = (id: string) => id.slice(0,2)+'/'+id.slice(2)
  const metadata = {dev:1,ino:2,uid:501,gid:20,mode:33024,links:1,size:15,mtime_ms:1,ctime_ms:2}
  const before = {path:objPath(emptyTreeSha),metadata,sha256:sha('a')}
  const after = {...before, metadata:{...metadata,mtime_ms:3,ctime_ms:4}}
  const packRow = {path:'pack/pack-'+'d'.repeat(40)+'.pack',metadata:{...metadata,ino:3},sha256:sha('b')}
  const addedRow = {path:objPath(added),metadata:{...metadata,ino:4},sha256:sha('c')}
  const original = {schema:'reviewed-v29-successor-native-object-baseline-v1',common_git_dir:'/fixture/.git',object_ids:[emptyTreeSha,packed],rows:[before,packRow]}
  const actualIds = [emptyTreeSha,packed,added], actualLayout = {rows:[after,addedRow,packRow],dirs:[]}
  const next = {...original,object_ids:actualIds,rows:actualLayout.rows}
  const transition = {object:emptyTreeSha,before,after}
  const transfer = {baseline_object_ids:[packed],transferred_object_ids:[emptyTreeSha],files:[{path:before.path,sha256:before.sha256,destination_metadata:before.metadata}]}
  it('accepts the exact transformed IDs/layout while keeping original transfer and empty transition distinct', () => {
    expect(() => r.validateForwardObjectBaselineTransform(original,next,actualIds,actualLayout,transition,transfer)).not.toThrow()
  })
  it('rejects arbitrary extra IDs, physical rows or missing original objects outside the exact observation', () => {
    expect(() => r.validateForwardObjectBaselineTransform(original,{...next,object_ids:[...actualIds,extra]},actualIds,actualLayout,transition,transfer)).toThrow()
    expect(() => r.validateForwardObjectBaselineTransform(original,{...next,rows:[...next.rows,{...addedRow,path:objPath(extra)}]},actualIds,actualLayout,transition,transfer)).toThrow()
    const missingIds = [emptyTreeSha,added], missingLayout = {rows:[after,addedRow],dirs:[]}
    expect(() => r.validateForwardObjectBaselineTransform(original,{...next,object_ids:missingIds,rows:missingLayout.rows},missingIds,missingLayout,transition,transfer)).toThrow()
  })
  it('rejects even mutually matching changed metadata other than the exact historical empty-tree timestamp transition', () => {
    const badPack = {...packRow,metadata:{...packRow.metadata,mtime_ms:9}}
    const drift = {rows:[after,addedRow,badPack],dirs:[]}
    expect(() => r.validateForwardObjectBaselineTransform(original,{...next,rows:drift.rows},actualIds,drift,transition,transfer)).toThrow()
    const changedEmpty = {...after,metadata:{...after.metadata,ino:99}}
    const wrong = {rows:[changedEmpty,addedRow,packRow],dirs:[]}
    expect(() => r.validateForwardObjectBaselineTransform(original,{...next,rows:wrong.rows},actualIds,wrong,{...transition,after:changedEmpty},transfer)).toThrow()
    expect(() => r.validateForwardObjectBaselineTransform(original,next,actualIds,actualLayout,transition,{...transfer,files:[{...transfer.files[0],destination_metadata:after.metadata}]})).toThrow()
  })
})
