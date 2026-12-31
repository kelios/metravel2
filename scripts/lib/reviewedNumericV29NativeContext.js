'use strict'

// Current successor native-hook context only. Existing C67 verifier still
// authenticates its own historical context, never reused as current evidence.
const fs = require('node:fs')
const path = require('node:path')
const { createHash } = require('node:crypto')
const { execFileSync } = require('node:child_process')
const V29_SHA = '2cc5b84b987c8bb096632f760e71d3ac347fb1f4'
const FORWARD_PARENT_SHA = '8291247a5908cd55c71e8fa850a87eb4d61ab4f2'
const SECOND_FORWARD_PARENT_SHA = 'aeabb62fb9762d4a8e19320dafbeb3f0da1e953f'
const THIRD_FORWARD_PARENT_SHA = '1fed147c347b23a3a049fc2cab7b25271ee42e80'
const FOURTH_FORWARD_PARENT_SHA = '176842cde5d4c2b155d5e397784b77a7b4a8d3d6'
const FIFTH_FORWARD_PARENT_SHA = '021f7adbd1915ad25ee76d3f92ab629258081cdb'
const SIXTH_FORWARD_PARENT_SHA = 'ba02692e8d73b5b6591da33cba06bb58845979a8'
const THIRD_FORWARD_PARENT_TREE = '78bfbb5ca21cf0deb7d41f5b1e27280bc680361a'
const FOURTH_FORWARD_PARENT_TREE = '331c4b4aaea491910d322eeace0a349f7c6c9a2e'
const FIFTH_FORWARD_PARENT_TREE = '062d096153a00414f101476b66a6e71f44decb47'
const SIXTH_FORWARD_PARENT_TREE = '47560d17fa8d97a7f4e59177a55c7da5495f8c6f'
const SECOND_FORWARD_PARENT_TREE = 'addc1fa5bf3b983abd523fabba061c8bdcad68b1'
const FORWARD_PARENT_TREE = '6ad078f427122a5a505b30f1f9f488ec445abdde'
// Exact ordinary-reviewed local siblings, never pushed/published. 9a's
// recapture was held by newly discovered advisories; 693d was the observed
// prior for b869, whose first real native push failed before mutation. fd8351f
// was the observed prior for c6225df, whose ordinary native push then stopped
// at the environment/secret guard. The next d1a0cbef prior was observed
// for c49af07, whose ordinary native push stopped at governance fixture
// tests. The next 25ac1497 prior was observed for dcb6c0d, whose
// ordinary native push stopped at the Expo blessed-version governance
// test. The next e3214e16 prior was observed for 2b581eb, whose
// ordinary native push stopped at five pending generated-Android tests.
// The next 741d1f7b prior was observed for 9bb2c948, whose ordinary
// native push stopped at bundle-budget release contract context tests.
// The next a71e281c prior was observed for a4837f28, whose ordinary
// native push stopped at deploy-publish-race fixture permissions.
// The next 64d9a39a prior was observed for e1603bed, whose ordinary
// native push stopped at absent pinned ignored book-renderer fonts.
// The next 4f1a9a6d prior was observed for b3810af3, whose ordinary
// native push stopped at a stale map dependency lock assertion.
// These are physical preservation roots only, not current source
// or CI acceptance.
const ABANDONED_SIBLINGS = Object.freeze([
  Object.freeze({ sourceSha: '9a52682b5fa88a0bd0fb494f11b5d4da4abe97b3', treeSha: '00041379fe04040f5a0cec6a4f3fcb5c12fa3fb1' }),
  Object.freeze({ sourceSha: '693dfc5af915853eeda0ab4d2d4460db4055dca6', treeSha: 'c8b71b3f76e565d58b7129b27dc07cd423163046' }),
  Object.freeze({ sourceSha: 'b86981b3a45301a8294f4a16b067ce7f291f9d27', treeSha: '55751c1a738d43aec1c97f85c9930ae8f3702a9c' }),
  Object.freeze({ sourceSha: 'fd8351f664dde9857e3b6a7d7e48bd4191ad239a', treeSha: '4cf6ad574b89656312b3384ced78ff414fba45db' }),
  Object.freeze({ sourceSha: 'c6225df08374c33d99d37107fd67d4ac369cf7aa', treeSha: '250481d2368e2e865a54d411a2d9f2961c967615' }),
  Object.freeze({ sourceSha: 'd1a0cbef757a6d05322dcc2db2fa8b0874a1b3f9', treeSha: 'b77563efe812ebf08cce11939ab564ea61aa911c' }),
  Object.freeze({ sourceSha: 'c49af07af6c7d92c967639ead00fe648e94c9fe3', treeSha: '585bc2f07d53eebae433cf120a3c0e57fc1cf4ae' }),
  Object.freeze({ sourceSha: '25ac1497a54a8d219a7b28959afd22da4dae9f39', treeSha: 'dbd4da481542f7437c546283f146d1677658f27d' }),
  Object.freeze({ sourceSha: 'dcb6c0d389bfe81585051d05033ae071cf16b2df', treeSha: 'a1dfcf6cf902134faed4c6083aea72ddcdaacbd2' }),
  Object.freeze({ sourceSha: 'e3214e167aa94b0598b5d1a8eca0316aded66604', treeSha: 'f5ce905f1c2d9543475f5a0730c04a6bbe8f6d8f' }),
  Object.freeze({ sourceSha: '2b581eb5c38942c9482c5a4b73b175fc6c541a3d', treeSha: '1710eac6cd2ce32c7817efa65d34c184ce1eae3b' }),
  Object.freeze({ sourceSha: '741d1f7bc5ba675863b013b74865efb912a8e6e9', treeSha: '466b151d574318dbcf492ca6ce4bddb57bba02bf' }),
  Object.freeze({ sourceSha: '9bb2c9486f9e3ad370324911dc1bf5315825a043', treeSha: '4ad6f3e8bff9aaa6168b7a78c0f8e9f94a165a91' }),
  Object.freeze({ sourceSha: 'a71e281c006e2e22ea906cecb8ceb48163a5878a', treeSha: '2cdeb01471f20a3f4f66887216a4b4b5fce0d319' }),
  Object.freeze({ sourceSha: 'a4837f2899ce3c08e3f4e5e3349e292f2cf99d2c', treeSha: '5a13758e09e2a3d3c0393d77bb201ca03630c713' }),
  Object.freeze({ sourceSha: '64d9a39a2026162cbe0aca20fbdde44b8d2fc2ff', treeSha: 'bc0a1e78fb63d7ade58f42a098cf5fe947a04ccc' }),
  Object.freeze({ sourceSha: 'e1603bed8c287430040b519532274534974ddd1d', treeSha: 'e66375db8f3b80f5f074f2e4213c00af6f48e788' }),
  Object.freeze({ sourceSha: '4f1a9a6dd575ba53c0e97526d4b72714b9da2ed9', treeSha: '2a6f449da7dc897660c817124d2aa50ca81cfa8a' }),
  Object.freeze({ sourceSha: 'b3810af3c0bea29d8c9ea691198b2586d408a016', treeSha: '1d6e111707995328aeb5dc983db869b0c805f622' }),
  Object.freeze({ sourceSha: 'd153de9a050878d59f8c23502815f6bcf1eae2c5', treeSha: '21fb696f7c8f58cc9e3fc1c1c9e16cbf3bc9dd66' }),
  Object.freeze({ sourceSha: 'a35865bbaa14a3a08373978cd812cb9b7be54943', treeSha: '71fbff2a0c90574d5fa27cb2a79d9e4a41d87774', parentSha: FORWARD_PARENT_SHA }),
  Object.freeze({ sourceSha: '214e7a06a34ba32266f86c000806aa3fc306dd46', treeSha: '1048f130ef6688bccbcb85124f79754bb1a78c56', parentSha: SECOND_FORWARD_PARENT_SHA }),
  // Actual reviewed prior and final preserved after the owner shell disconnected.
  Object.freeze({ sourceSha: 'fbf81bbef2728375ffa5ef9ae8730727722498a3', treeSha: '765e4b71096d7e8bbfc8a8150177786627c0054a', parentSha: THIRD_FORWARD_PARENT_SHA }),
  Object.freeze({ sourceSha: '5dc35f5f5815786ec5bb545805abf9dcc7e45266', treeSha: '4945d3d7d5a68fff179167b39193daee4d5896fe', parentSha: THIRD_FORWARD_PARENT_SHA }),
  Object.freeze({ sourceSha: '6d0e8078a560f41da058c3aa56c118c5a7df7a07', treeSha: '9d8a03fa9c73669e8ac739cd0e7567678ecfa79d', parentSha: THIRD_FORWARD_PARENT_SHA }),
  // Ordinary native env-secret scanner rejected a legitimate Git parent literal; preserve the observed source siblings.
  Object.freeze({ sourceSha: '68280513d09af1db6fb2c116566fabd7a1d3320b', treeSha: '9a82cb13ff8847a30b88bb48a85fc63d99e2b6fc', parentSha: THIRD_FORWARD_PARENT_SHA }),
  Object.freeze({ sourceSha: '62e5c3efcb3c1637e9207057b00ac3c52ff456ab', treeSha: '28f1e38c8c14de1f696551ead1d2fa8c288299fe', parentSha: THIRD_FORWARD_PARENT_SHA }),
  Object.freeze({ sourceSha: '898862ec05e40ec878939948e3066a387689a8c2', treeSha: '968f39b493836057bf1cfb7480cb4e295a3dc479', parentSha: THIRD_FORWARD_PARENT_SHA }),
  Object.freeze({ sourceSha: 'd108cce929f38e84dc08d5b352952cec3c94b829', treeSha: '547b92f74091d5ac88a622d6a305b9a1547310ac', parentSha: FOURTH_FORWARD_PARENT_SHA }),
  Object.freeze({ sourceSha: 'fa69f0226e80d3d2453b2e42cf78e475d9c2d7b0', treeSha: '8dc45f32abfee993cff9af6b9ba288da19ec97d5', parentSha: FIFTH_FORWARD_PARENT_SHA }),
  // Ordinary native related-test fixture HOLD; preserve exact actual local prior and final.
  Object.freeze({ sourceSha: 'd842995107ef2ad4234ebe755292a66dbbb0864b', treeSha: '7654ca5ef8e2f0e57de2e5fe37e778e25d4aef0e', parentSha: SIXTH_FORWARD_PARENT_SHA }),
  Object.freeze({ sourceSha: 'fb49898b0d22d7483689c7013da2881733651b61', treeSha: '4be8bc23c06007edf616a3f6b688be0d16c47b0f', parentSha: SIXTH_FORWARD_PARENT_SHA }),
])
const ABANDONED_SIBLING_SHAS = Object.freeze(ABANDONED_SIBLINGS.map(row => row.sourceSha))
const ORIGIN = 'https://github.com/kelios/metravel2.git'
const SYSTEM_GIT = '/usr/bin/git'
const GIT_EXEC = '/Applications/Xcode.app/Contents/Developer/usr/libexec/git-core'
const verifiedContexts = new WeakSet()
const protectedEnvironments = new WeakMap()
const need = condition => { if (!condition) throw new Error('Unverified V29 successor native context') }
const hex = (value, n = 40) => typeof value === 'string' && value.length === n && /^[0-9a-f]+$/.test(value)
const same = (left, right) => JSON.stringify(left) === JSON.stringify(right)
const meta = stat => [stat.dev, stat.ino, stat.uid, stat.gid, stat.mode, stat.nlink, stat.size, stat.mtimeMs, stat.ctimeMs]
function exactRoot(root) {
  const stat = fs.lstatSync(root)
  need(path.isAbsolute(root) && path.resolve(root) === root && fs.realpathSync(root) === root
    && stat.isDirectory() && !stat.isSymbolicLink() && stat.uid === 501 && stat.gid === 20 && (stat.mode & 0o022) === 0)
  return meta(stat)
}
function ownedRead(file, max = 1024 * 1024) {
  const stat = fs.lstatSync(file)
  need(stat.isFile() && !stat.isSymbolicLink() && fs.realpathSync(file) === file && stat.uid === 501
    && stat.gid === 20 && stat.nlink === 1 && stat.size > 0 && stat.size <= max)
  const fd = fs.openSync(file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK)
  try {
    need(same(meta(stat), meta(fs.fstatSync(fd))))
    const bytes = fs.readFileSync(fd)
    need(bytes.length === stat.size && same(meta(stat), meta(fs.fstatSync(fd))) && same(meta(stat), meta(fs.lstatSync(file))))
    return bytes
  } finally { fs.closeSync(fd) }
}
// Protected Git/GH commands receive the complete generated safe env. A
// verifier Node child revalidates its incoming env and regenerates these
// exact four self-generated transport controls; do not feed generated
// transport controls back in as untrusted ambient overrides.
function verifierChildEnvironment(safe) {
  const child = { ...safe }
  for (const [key, value] of Object.entries({ GIT_NO_REPLACE_OBJECTS: '1', GIT_TERMINAL_PROMPT: '0',
    GH_NO_UPDATE_NOTIFIER: '1', GH_NO_EXTENSION_UPDATE_NOTIFIER: '1' })) {
    need(child[key] === value); delete child[key]
  }
  return child
}
function noPath(file) {
  try { fs.lstatSync(file) } catch (error) { if (error.code === 'ENOENT') return; throw error }
  need(false)
}
// Pure fixture shape: a full native invocation carrying exactly the actual
// main advertised V29 merge-base and sealed current source. Mere shape is not
// authorization; physical Git and current lease/ref checks below are required.
function validateCurrentSourceRoots(candidate, priorProofSha) {
  need(hex(candidate) && hex(priorProofSha) && candidate !== V29_SHA && priorProofSha !== V29_SHA
    && candidate !== FORWARD_PARENT_SHA && priorProofSha !== FORWARD_PARENT_SHA
    && candidate !== SECOND_FORWARD_PARENT_SHA && priorProofSha !== SECOND_FORWARD_PARENT_SHA
    && candidate !== THIRD_FORWARD_PARENT_SHA && priorProofSha !== THIRD_FORWARD_PARENT_SHA
    && candidate !== FOURTH_FORWARD_PARENT_SHA && priorProofSha !== FOURTH_FORWARD_PARENT_SHA
    && candidate !== FIFTH_FORWARD_PARENT_SHA && priorProofSha !== FIFTH_FORWARD_PARENT_SHA
    && candidate !== SIXTH_FORWARD_PARENT_SHA && priorProofSha !== SIXTH_FORWARD_PARENT_SHA
    && candidate !== priorProofSha && !ABANDONED_SIBLING_SHAS.includes(candidate)
    && !ABANDONED_SIBLING_SHAS.includes(priorProofSha))
}
function validateNativeContextShape(env, cwd, expected, parent = V29_SHA) {
  need([V29_SHA, FORWARD_PARENT_SHA, SECOND_FORWARD_PARENT_SHA, THIRD_FORWARD_PARENT_SHA, FOURTH_FORWARD_PARENT_SHA, FIFTH_FORWARD_PARENT_SHA, SIXTH_FORWARD_PARENT_SHA].includes(parent))
  need(expected && hex(expected.candidate) && ![V29_SHA, FORWARD_PARENT_SHA, SECOND_FORWARD_PARENT_SHA, THIRD_FORWARD_PARENT_SHA, FOURTH_FORWARD_PARENT_SHA, FIFTH_FORWARD_PARENT_SHA, SIXTH_FORWARD_PARENT_SHA].includes(expected.candidate)
    && !ABANDONED_SIBLING_SHAS.includes(expected.candidate) && hex(expected.tree)
    && hex(expected.owner_token) && cwd === expected.owner_root && expected.origin === ORIGIN
    && path.isAbsolute(expected.owner_root) && path.isAbsolute(expected.canonical_root)
    && path.resolve(expected.owner_root) === expected.owner_root && path.resolve(expected.canonical_root) === expected.canonical_root
    && expected.owner_root !== expected.canonical_root
    && expected.common_git_dir === path.join(expected.canonical_root, '.git')
    && expected.owner_git_dir === path.join(expected.common_git_dir, 'worktrees', path.basename(expected.owner_root))
    && !expected.owner_root.startsWith(expected.canonical_root + path.sep))
  const gitKeys = Object.keys(env).filter(key => ['GIT_DIR', 'GIT_PREFIX', 'GIT_EXEC_PATH'].includes(key.toUpperCase())).sort()
  need(same(gitKeys, ['GIT_EXEC_PATH']) && env.GIT_EXEC_PATH === GIT_EXEC
    && env.MT_PRE_PUSH_REQUIRED === '1' && env.MT_PRE_PUSH_RANGES === `\n${parent} ${parent} ${expected.candidate}`)
}
function verifyHookFile(root, name, expected) {
  const file = path.join(root, 'githooks', name)
  const stat = fs.lstatSync(file), bytes = ownedRead(file)
  need((stat.mode & 0o111) !== 0 && same(meta(stat), meta(fs.lstatSync(file))) && hex(expected, 64)
    && createHash('sha256').update(bytes).digest('hex') === expected)
}
function parseRemote(value, candidate, ownerToken, phase, parent = V29_SHA) {
  need([V29_SHA, FORWARD_PARENT_SHA, SECOND_FORWARD_PARENT_SHA, THIRD_FORWARD_PARENT_SHA, FOURTH_FORWARD_PARENT_SHA, FIFTH_FORWARD_PARENT_SHA, SIXTH_FORWARD_PARENT_SHA].includes(parent))
  need(['native-before-push', 'ordinary'].includes(phase))
  const lines = value.split('\n').filter(Boolean).map(row => row.split('\t'))
  need([2, 3].includes(lines.length) && lines.every(row => row.length === 2 && hex(row[0])
    && ['refs/heads/main', 'refs/release/owner', 'refs/release/busy'].includes(row[1]))
    && new Set(lines.map(row => row[1])).size === lines.length)
  const refs = Object.fromEntries(lines.map(([sha, ref]) => [ref, sha]))
  const main = refs['refs/heads/main'], busy = refs['refs/release/busy']
  need(refs['refs/release/owner'] === ownerToken && [parent, candidate].includes(main))
  if (phase === 'native-before-push') need(main === parent && busy === undefined)
  if (busy !== undefined) need(main === candidate && busy !== candidate && busy !== ownerToken)
  return refs
}
function ordinaryRoots(expected, root) {
  need(expected && expected.origin === ORIGIN && path.isAbsolute(expected.owner_root) && path.isAbsolute(expected.canonical_root)
    && expected.owner_root !== expected.canonical_root && expected.common_git_dir === path.join(expected.canonical_root, '.git')
    && expected.owner_git_dir === path.join(expected.common_git_dir, 'worktrees', path.basename(expected.owner_root))
    && !expected.owner_root.startsWith(expected.canonical_root + path.sep))
  const deploy = path.join(path.dirname(expected.canonical_root), 'worktrees', 'deploy-prod')
  need([expected.owner_root, expected.canonical_root, deploy].includes(root) && deploy !== expected.owner_root)
  return { deploy, deployGit: path.join(expected.common_git_dir, 'worktrees', 'deploy-prod') }
}
function deriveOrdinarySource(env, expected, root) {
  ordinaryRoots(expected, root)
  need(!Object.keys(env).some(key => ['GIT_DIR', 'GIT_PREFIX', 'GIT_EXEC_PATH'].includes(key.toUpperCase()))
    && env.MT_PRE_PUSH_REQUIRED !== '1' && !env.MT_PRE_PUSH_RANGES && !Object.hasOwn(expected, 'candidate') && !Object.hasOwn(expected, 'tree'))
  const original = require('./reviewedNumericC67UaRecovery')
  original.verifyIsolatedOrigin(root, ORIGIN)
  const safe = original.isoGitSafeEnvironment(env)
  const call = args => execFileSync(SYSTEM_GIT, args, { cwd: root, env: safe, timeout: 20000,
    maxBuffer: 32 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] }).toString('utf8').trim()
  const candidate = call(['rev-parse', 'HEAD']), tree = call(['rev-parse', 'HEAD^{tree}'])
  need(hex(candidate) && hex(tree) && call(['rev-parse', 'HEAD^']) === SIXTH_FORWARD_PARENT_SHA)
  return { candidate, tree, safe }
}
function validateBusyCommit(raw, busy, parentLine, type, candidate) {
  const lines = raw.split('\n')
  need(type === 'commit' && parentLine === busy && lines.length === 7
    && lines[0] === 'tree 4b825dc642cb6eb9a060e54bf8d69288fbee4904'
    && /^author [^<>\n]+ <[^<>\n]+> \d+ [+-]\d{4}$/.test(lines[1])
    && /^committer [^<>\n]+ <[^<>\n]+> \d+ [+-]\d{4}$/.test(lines[2])
    && lines[3] === '' && lines[4] === 'выкат web ' + candidate.slice(0, 9) && lines[5] === ''
    && /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(lines[6]))
}
// Obtain actual final source only through the authenticated native system
// path and protected ordinary Git configuration. No candidate SHA/tree
// comes from the prior observation's pin values or an ambient override.
function deriveActualSource(env, expected) {
  const cwd = process.cwd(), original = require('./reviewedNumericC67UaRecovery')
  need(expected && !Object.hasOwn(expected, 'candidate') && !Object.hasOwn(expected, 'tree')
    && cwd === expected.owner_root && expected.origin === ORIGIN && env.GIT_EXEC_PATH === GIT_EXEC
    && !Object.keys(env).some(key => ['GIT_DIR', 'GIT_PREFIX'].includes(key.toUpperCase())))
  original.verifyActualGitPath(env, true)
  const ordinary = { ...env, PATH: original.isolatedChildPath(env.PATH) }
  delete ordinary.GIT_EXEC_PATH
  original.verifyActualGitPath(ordinary, false)
  const safe = original.isoGitSafeEnvironment(ordinary)
  const roots = [expected.owner_root, expected.canonical_root, expected.common_git_dir, expected.owner_git_dir]
  const before = roots.map(exactRoot)
  need(same(before.map(row => row.slice(0, 5)), expected.root_identities))
  execFileSync(process.execPath, ['-e',
    'require(process.argv[1]).verifyIsolatedOrigin(process.argv[2],process.argv[3])',
    require.resolve('./reviewedNumericC67UaRecovery'), cwd, ORIGIN],
  { cwd, env: verifierChildEnvironment(safe), timeout: 120000, maxBuffer: 16384, stdio: ['ignore', 'pipe', 'pipe'] })
  const call = args => execFileSync(SYSTEM_GIT, args, { cwd, env: safe, timeout: 20000,
    maxBuffer: 32 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] }).toString('utf8').trim()
  need(call(['rev-parse', '--path-format=absolute', '--git-dir']) === expected.owner_git_dir
    && call(['rev-parse', '--path-format=absolute', '--git-common-dir']) === expected.common_git_dir
    && call(['rev-parse', 'HEAD^']) === SIXTH_FORWARD_PARENT_SHA)
  const candidate = call(['rev-parse', 'HEAD']), tree = call(['rev-parse', 'HEAD^{tree}'])
  need(hex(candidate) && hex(tree) && call(['status', '--porcelain=v1', '--untracked-files=all']) === ''
    && same(before, roots.map(exactRoot)))
  validateNativeContextShape(env, cwd, { ...expected, candidate, tree }, SIXTH_FORWARD_PARENT_SHA)
  return { candidate, tree, safe }
}
// Actual current native readbacks; expected must be from the independently
// sealed successor observation. Do not call with a reviewer-free local object.
// This function performs no push, deploy, ref writes, or credential reads.
function verifyNativeContext(env, expected, ordinaryRoot = null, bridgeFacts) {
  // Only the actual protected deterministic sibling bridge may admit its own
  // prior source objects. A caller-supplied commit or shape-only receipt is
  // never a reachability root.
  const prior = require('./reviewedNumericUnpublishedV29Successor').assertVerifiedPriorBridgeFacts(bridgeFacts)
  need(prior.currentSha === expected.candidate && prior.currentTree === expected.tree && hex(prior.priorProofTree))
  validateCurrentSourceRoots(expected.candidate, prior.priorProofSha)
  const isOrdinary = ordinaryRoot !== null
  const cwd = isOrdinary ? expected.owner_root : process.cwd()
  const ordinaryLayout = isOrdinary ? ordinaryRoots(expected, ordinaryRoot) : null
  if (!isOrdinary) validateNativeContextShape(env, cwd, expected, SIXTH_FORWARD_PARENT_SHA)
  else need(!env.GIT_EXEC_PATH && env.MT_PRE_PUSH_REQUIRED !== '1' && !env.MT_PRE_PUSH_RANGES)
  const original = require('./reviewedNumericC67UaRecovery')
  // Independently authenticate native system binary path, then derive the
  // same fixed ordinary child env without the one legitimate injection.
  if (!isOrdinary) original.verifyActualGitPath(env, true)
  const ordinary = isOrdinary ? { ...env } : { ...env, PATH: original.isolatedChildPath(env.PATH) }
  delete ordinary.GIT_EXEC_PATH
  original.verifyActualGitPath(ordinary, false)
  const safe = original.isoGitSafeEnvironment(ordinary)
  const roots = [expected.owner_root, expected.canonical_root, expected.common_git_dir, expected.owner_git_dir]
  const before = roots.map(exactRoot)
  const deployActive = isOrdinary && ordinaryRoot === ordinaryLayout.deploy
  if (deployActive) roots.push(ordinaryLayout.deploy, ordinaryLayout.deployGit)
  const fullBefore = roots.map(exactRoot)
  // The prior observation binds physical root identity, not mtime/size after
  // a legitimate final pin-only checkout. Full actual metadata is still
  // bracketed within this invocation and exact source bridge is mandatory.
  need(same(before.map(row => row.slice(0, 5)), expected.root_identities))
  const call = (root, args, timeout = 20000, maxBuffer = 32 * 1024 * 1024) =>
    execFileSync(SYSTEM_GIT, args, { cwd: root, env: safe, timeout, maxBuffer, stdio: ['ignore', 'pipe', 'pipe'] }).toString('utf8').trim()
  const owned = file => ownedRead(file).toString('utf8')
  const gitdir = expected.owner_git_dir, common = expected.common_git_dir
  const verifyOrigin = root => {
    // Existing exact protected transport/config verifier, executed with
    // fixed safe env in a fresh process, not its old C67 hook context.
    execFileSync(process.execPath, ['-e',
      'require(process.argv[1]).verifyIsolatedOrigin(process.argv[2],process.argv[3])',
      require.resolve('./reviewedNumericC67UaRecovery'), root, ORIGIN],
    { cwd: root, env: verifierChildEnvironment(safe), timeout: 120000, maxBuffer: 16384, stdio: ['ignore', 'pipe', 'pipe'] })
  }
  let busy
  const verifyLocal = () => {
    need(owned(path.join(cwd, '.git')) === `gitdir: ${gitdir}\n`
      && owned(path.join(gitdir, 'commondir')) === '../..\n'
      && owned(path.join(gitdir, 'gitdir')) === `${cwd}/.git\n`
      && owned(path.join(gitdir, 'HEAD')) === expected.candidate + '\n'
      && owned(path.join(gitdir, 'refs/worktree/release-owner')) === expected.owner_token + '\n')
    const busyFile = path.join(gitdir, 'refs/worktree/release-busy')
    if (busy === undefined) noPath(busyFile)
    else {
      need(owned(busyFile) === busy + '\n' && call(cwd, ['rev-parse', '--verify', 'refs/worktree/release-busy']) === busy)
      for (const [file, blob] of [['scripts/deploy-prod.sh', 'c1820a2cbb141ab34eec3ab86a78ac3a9423a68e'], ['scripts/release-queue.js', 'cae9ffd0a154006c7c04a62309a8397bb9eba98e']])
        need(call(cwd, ['hash-object', '--no-filters', path.join(cwd, file)]) === blob)
      validateBusyCommit(call(cwd, ['cat-file', '-p', busy]), busy, call(cwd, ['rev-list', '--parents', '-n', '1', busy]), call(cwd, ['cat-file', '-t', busy]), expected.candidate)
    }
    if (deployActive) {
      const dep = ordinaryLayout.deploy, dg = ordinaryLayout.deployGit
      need(owned(path.join(dep, '.git')) === `gitdir: ${dg}\n` && owned(path.join(dg, 'commondir')) === '../..\n'
        && owned(path.join(dg, 'gitdir')) === `${dep}/.git\n` && owned(path.join(dg, 'HEAD')) === expected.candidate + '\n'
        && call(dep, ['rev-parse', '--path-format=absolute', '--git-dir']) === dg)
    }
    for (const root of [cwd, expected.canonical_root, ...(deployActive ? [ordinaryLayout.deploy] : [])]) {
      need(call(root, ['rev-parse', 'HEAD']) === expected.candidate
        && call(root, ['rev-parse', 'HEAD^']) === SIXTH_FORWARD_PARENT_SHA
        && call(root, ['rev-parse', 'HEAD^{tree}']) === expected.tree
        && call(root, ['status', '--porcelain=v1', '--untracked-files=all']) === ''
        && call(root, ['rev-parse', '--path-format=absolute', '--git-common-dir']) === common
        && call(root, ['--exec-path']) === GIT_EXEC)
      verifyOrigin(root)
      verifyHookFile(root, 'pre-commit', expected.hooks['pre-commit'])
      verifyHookFile(root, 'pre-push', expected.hooks['pre-push'])
    }
    need(call(cwd, ['rev-parse', '--path-format=absolute', '--git-dir']) === gitdir
      && call(cwd, ['rev-parse', '--verify', 'refs/worktree/release-owner']) === expected.owner_token
      && call(cwd, ['rev-list', '--parents', '-n1', prior.priorProofSha]) === `${prior.priorProofSha} ${SIXTH_FORWARD_PARENT_SHA}`
      && call(cwd, ['rev-parse', prior.priorProofSha + '^{tree}']) === prior.priorProofTree
      && call(cwd, ['rev-list', '--parents', '-n1', FORWARD_PARENT_SHA]) === `${FORWARD_PARENT_SHA} ${V29_SHA}`
      && call(cwd, ['rev-parse', FORWARD_PARENT_SHA + '^{tree}']) === FORWARD_PARENT_TREE
      && call(cwd, ['rev-list', '--parents', '-n1', SECOND_FORWARD_PARENT_SHA]) === `${SECOND_FORWARD_PARENT_SHA} ${FORWARD_PARENT_SHA}`
      && call(cwd, ['rev-parse', SECOND_FORWARD_PARENT_SHA + '^{tree}']) === SECOND_FORWARD_PARENT_TREE
      && call(cwd, ['rev-list', '--parents', '-n1', THIRD_FORWARD_PARENT_SHA]) === `${THIRD_FORWARD_PARENT_SHA} ${SECOND_FORWARD_PARENT_SHA}`
      && call(cwd, ['rev-parse', THIRD_FORWARD_PARENT_SHA + '^{tree}']) === THIRD_FORWARD_PARENT_TREE
      && call(cwd, ['rev-list', '--parents', '-n1', FOURTH_FORWARD_PARENT_SHA]) === `${FOURTH_FORWARD_PARENT_SHA} ${THIRD_FORWARD_PARENT_SHA}`
      && call(cwd, ['rev-parse', FOURTH_FORWARD_PARENT_SHA + '^{tree}']) === FOURTH_FORWARD_PARENT_TREE
      && call(cwd, ['rev-list', '--parents', '-n1', FIFTH_FORWARD_PARENT_SHA]) === `${FIFTH_FORWARD_PARENT_SHA} ${FOURTH_FORWARD_PARENT_SHA}`
      && call(cwd, ['rev-parse', FIFTH_FORWARD_PARENT_SHA + '^{tree}']) === FIFTH_FORWARD_PARENT_TREE
      && call(cwd, ['rev-list', '--parents', '-n1', SIXTH_FORWARD_PARENT_SHA]) === `${SIXTH_FORWARD_PARENT_SHA} ${FIFTH_FORWARD_PARENT_SHA}`
      && call(cwd, ['rev-parse', SIXTH_FORWARD_PARENT_SHA + '^{tree}']) === SIXTH_FORWARD_PARENT_TREE
      && ABANDONED_SIBLINGS.every(({ sourceSha, treeSha, parentSha = V29_SHA }) =>
        call(cwd, ['rev-list', '--parents', '-n1', sourceSha]) === `${sourceSha} ${parentSha}`
        && call(cwd, ['rev-parse', sourceSha + '^{tree}']) === treeSha))
    need(same(fullBefore, roots.map(exactRoot)))
  }
  const remote = call(cwd, ['-c', 'http.followRedirects=false', 'ls-remote', 'origin',
    'refs/release/owner', 'refs/release/busy', 'refs/heads/main'])
  const remotePhase = isOrdinary ? 'ordinary' : 'native-before-push'
  const refs = parseRemote(remote, expected.candidate, expected.owner_token, remotePhase, SIXTH_FORWARD_PARENT_SHA)
  busy = refs['refs/release/busy']
  const phase = !isOrdinary ? 'native-before-push' : busy ? 'production-before-deploy' : refs['refs/heads/main'] === SIXTH_FORWARD_PARENT_SHA ? 'ordinary-before-push' : 'ordinary-after-push'
  if (isOrdinary && env.DEPLOY === '1') need(phase === 'production-before-deploy')
  verifyLocal()
  // Re-run exact local checks and live remote after all consumers complete.
  const finalCheck = () => {
    verifyLocal()
    const after = call(cwd, ['-c', 'http.followRedirects=false', 'ls-remote', 'origin',
      'refs/release/owner', 'refs/release/busy', 'refs/heads/main'])
    need(after === remote)
    parseRemote(after, expected.candidate, expected.owner_token, remotePhase, SIXTH_FORWARD_PARENT_SHA)
  }
  // The externally consumed context can execute only these exact read-only
  // object inspection commands; it is not a general Git command capability.
  const readOnlyCall = (root, args, timeout) => {
    const allowed = root === expected.canonical_root && [
      ['for-each-ref', '--format=%(refname)', 'refs/replace'],
      ['cat-file', '--batch-all-objects', '--unordered', '--batch-check=%(objectname)'],
      ['fsck', '--full', '--strict', '--no-reflogs'],
    ].some(row => same(row, args))
      || root === cwd && same(args, ['rev-list', '--objects', '--no-object-names', expected.candidate, expected.owner_token, prior.priorProofSha, ...ABANDONED_SIBLING_SHAS, ...(busy === undefined ? [] : [busy])])
    need(allowed && Number.isSafeInteger(timeout ?? 20000) && (timeout ?? 20000) > 0 && (timeout ?? 20000) <= 300000)
    return call(root, args, timeout)
  }
  const context = Object.freeze({ call: readOnlyCall, finalCheck, ownerRoot: cwd, canonicalRoot: expected.canonical_root,
    commonGitDir: common, candidate: expected.candidate, ownerToken: expected.owner_token, priorProofSha: prior.priorProofSha, abandonedSiblingShas: ABANDONED_SIBLING_SHAS, phase, busyToken: busy,
    ...(deployActive ? { deployRoot: ordinaryLayout.deploy } : {}) })
  verifiedContexts.add(context); protectedEnvironments.set(context, Object.freeze({ ...safe }))
  return context
}
function assertVerifiedContext(context) { need(verifiedContexts.has(context)); return context }
function protectedEnvironmentFor(context, root) {
  assertVerifiedContext(context)
  need([context.ownerRoot, context.canonicalRoot, context.deployRoot].includes(root))
  return { ...protectedEnvironments.get(context) }
}
module.exports = { verifierChildEnvironment, validateCurrentSourceRoots, validateNativeContextShape, parseRemote, validateBusyCommit, deriveOrdinarySource, deriveActualSource, verifyNativeContext, assertVerifiedContext, protectedEnvironmentFor }
