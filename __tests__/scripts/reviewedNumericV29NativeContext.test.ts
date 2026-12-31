/** @jest-environment node */
export {}
const native = require('../../scripts/lib/reviewedNumericV29NativeContext')
describe('exact V29 successor native-hook shape', () => {
  const v29Sha = '2cc5b84b987c8bb096632f760e71d3ac347fb1f4', candidate = 'a'.repeat(40), token = 'b'.repeat(40)
  const expected = { candidate, tree: 'c'.repeat(40), owner_token: token,
    origin: 'https://github.com/kelios/metravel2.git',
    owner_root: '/fixture/worktrees/release', canonical_root: '/fixture/canon',
    common_git_dir: '/fixture/canon/.git', owner_git_dir: '/fixture/canon/.git/worktrees/release' }
  const env = { GIT_EXEC_PATH: '/Applications/Xcode.app/Contents/Developer/usr/libexec/git-core',
    MT_PRE_PUSH_REQUIRED: '1', MT_PRE_PUSH_RANGES: '\n'+v29Sha+' '+v29Sha+' '+candidate }
  it('allows only exact current native shape and rejects local Git overrides and old C67 ranges', () => {
    expect(() => native.validateNativeContextShape(env, expected.owner_root, expected)).not.toThrow()
    for (const change of [{ GIT_DIR: '/other' }, { GIT_PREFIX: 'other' }, { MT_PRE_PUSH_REQUIRED: '0' },
      { MT_PRE_PUSH_RANGES: '\n'+'5e7fcb263c461075d479f4512ea3ac73ec6cae9e '+'5e7fcb263c461075d479f4512ea3ac73ec6cae9e '+candidate },
      { GIT_EXEC_PATH: '/tmp/git' }]) {
      expect(() => native.validateNativeContextShape({ ...env, ...change }, expected.owner_root, expected)).toThrow()
    }
    expect(() => native.validateNativeContextShape(env, expected.canonical_root, expected)).toThrow()
    expect(() => native.assertVerifiedContext({ call: jest.fn() })).toThrow()
    const successor = require('../../scripts/lib/reviewedNumericUnpublishedV29Successor')
    const forged = { currentSha: candidate, currentTree: expected.tree, priorProofSha: 'd'.repeat(40), priorProofTree: 'e'.repeat(40) }
    expect(() => successor.assertVerifiedPriorBridgeFacts(forged)).toThrow()
    expect(() => native.verifyNativeContext(env, expected, null, forged)).toThrow()
  })
  it('requires the exact forward parent for new native ranges and remote phase', () => {
    const forwardParentSha = '8291247a5908cd55c71e8fa850a87eb4d61ab4f2'
    const forwardEnv = { ...env, MT_PRE_PUSH_RANGES: '\n'+forwardParentSha+' '+forwardParentSha+' '+candidate }
    expect(() => native.validateNativeContextShape(forwardEnv, expected.owner_root, expected, forwardParentSha)).not.toThrow()
    expect(() => native.validateNativeContextShape(env, expected.owner_root, expected, forwardParentSha)).toThrow()
    expect(() => native.validateNativeContextShape(forwardEnv, expected.owner_root, expected, token)).toThrow()
    const remote = forwardParentSha+'\trefs/heads/main\n'+token+'\trefs/release/owner'
    expect(() => native.parseRemote(remote, candidate, token, 'native-before-push', forwardParentSha)).not.toThrow()
    expect(() => native.parseRemote(remote.replace(forwardParentSha, v29Sha), candidate, token, 'native-before-push', forwardParentSha)).toThrow()
    expect(() => native.validateCurrentSourceRoots(candidate, forwardParentSha)).toThrow()
    const secondForwardParentSha = 'aeabb62fb9762d4a8e19320dafbeb3f0da1e953f'
    const secondEnv = {...env,MT_PRE_PUSH_RANGES:'\n'+secondForwardParentSha+' '+secondForwardParentSha+' '+candidate}
    expect(() => native.validateNativeContextShape(secondEnv,expected.owner_root,expected,secondForwardParentSha)).not.toThrow()
    expect(() => native.validateNativeContextShape(forwardEnv,expected.owner_root,expected,secondForwardParentSha)).toThrow()
    expect(() => native.parseRemote(remote,candidate,token,'native-before-push',secondForwardParentSha)).toThrow()
    expect(() => native.parseRemote(remote.replace(forwardParentSha,secondForwardParentSha),candidate,token,'native-before-push',secondForwardParentSha)).not.toThrow()
    expect(() => native.validateCurrentSourceRoots(candidate,secondForwardParentSha)).toThrow()
    const thirdForwardParentSha = '1fed147c347b23a3a049fc2cab7b25271ee42e80'
    const thirdEnv = {...env,MT_PRE_PUSH_RANGES:'\n'+thirdForwardParentSha+' '+thirdForwardParentSha+' '+candidate}
    expect(()=>native.validateNativeContextShape(thirdEnv,expected.owner_root,expected,thirdForwardParentSha)).not.toThrow()
    expect(()=>native.validateNativeContextShape(secondEnv,expected.owner_root,expected,thirdForwardParentSha)).toThrow()
    expect(()=>native.parseRemote(remote,candidate,token,'native-before-push',thirdForwardParentSha)).toThrow()
    expect(()=>native.parseRemote(remote.replace(forwardParentSha,thirdForwardParentSha),candidate,token,'native-before-push',thirdForwardParentSha)).not.toThrow()
    expect(()=>native.validateCurrentSourceRoots(candidate,thirdForwardParentSha)).toThrow()
    const fourthForwardParentSha = '176842cde5d4c2b155d5e397784b77a7b4a8d3d6'
    const fourthEnv = {...env,MT_PRE_PUSH_RANGES:'\n'+fourthForwardParentSha+' '+fourthForwardParentSha+' '+candidate}
    expect(()=>native.validateNativeContextShape(fourthEnv,expected.owner_root,expected,fourthForwardParentSha)).not.toThrow()
    expect(()=>native.validateNativeContextShape(thirdEnv,expected.owner_root,expected,fourthForwardParentSha)).toThrow()
    expect(()=>native.parseRemote(remote,candidate,token,'native-before-push',fourthForwardParentSha)).toThrow()
    expect(()=>native.parseRemote(remote.replace(forwardParentSha,fourthForwardParentSha),candidate,token,'native-before-push',fourthForwardParentSha)).not.toThrow()
    expect(()=>native.validateCurrentSourceRoots(candidate,fourthForwardParentSha)).toThrow()
    const fifthForwardParentSha = '021f7adbd1915ad25ee76d3f92ab629258081cdb'
    const fifthEnv = {...env,MT_PRE_PUSH_RANGES:'\n'+fifthForwardParentSha+' '+fifthForwardParentSha+' '+candidate}
    expect(()=>native.validateNativeContextShape(fifthEnv,expected.owner_root,expected,fifthForwardParentSha)).not.toThrow()
    expect(()=>native.validateNativeContextShape(fourthEnv,expected.owner_root,expected,fifthForwardParentSha)).toThrow()
    expect(()=>native.parseRemote(remote,candidate,token,'native-before-push',fifthForwardParentSha)).toThrow()
    expect(()=>native.parseRemote(remote.replace(forwardParentSha,fifthForwardParentSha),candidate,token,'native-before-push',fifthForwardParentSha)).not.toThrow()
    expect(()=>native.validateCurrentSourceRoots(candidate,fifthForwardParentSha)).toThrow()
    const sixthForwardParentSha = 'ba02692e8d73b5b6591da33cba06bb58845979a8'
    const sixthEnv = {...env,MT_PRE_PUSH_RANGES:'\n'+sixthForwardParentSha+' '+sixthForwardParentSha+' '+candidate}
    expect(()=>native.validateNativeContextShape(sixthEnv,expected.owner_root,expected,sixthForwardParentSha)).not.toThrow()
    expect(()=>native.validateNativeContextShape(fifthEnv,expected.owner_root,expected,sixthForwardParentSha)).toThrow()
    expect(()=>native.parseRemote(remote,candidate,token,'native-before-push',sixthForwardParentSha)).toThrow()
    expect(()=>native.parseRemote(remote.replace(forwardParentSha,sixthForwardParentSha),candidate,token,'native-before-push',sixthForwardParentSha)).not.toThrow()
    expect(()=>native.validateCurrentSourceRoots(candidate,sixthForwardParentSha)).toThrow()
  })
  it('forbids each exact abandoned local sibling as either current or prior source', () => {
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
    const firstForwardAbandonedPriorSha = 'a35865bbaa14a3a08373978cd812cb9b7be54943'
    const secondForwardAbandonedPriorSha = '214e7a06a34ba32266f86c000806aa3fc306dd46'
    const thirdForwardAbandonedPriorSha = 'fbf81bbef2728375ffa5ef9ae8730727722498a3'
    const thirdForwardAbandonedFinalSha = '5dc35f5f5815786ec5bb545805abf9dcc7e45266'
    const thirdOwnerRenewalAbandonedPriorSha = '6d0e8078a560f41da058c3aa56c118c5a7df7a07'
    const thirdNodeExactAbandonedPriorSha = '68280513d09af1db6fb2c116566fabd7a1d3320b'
    const thirdNodeExactAbandonedFinalSha = '62e5c3efcb3c1637e9207057b00ac3c52ff456ab'
    const latestThirdAbandonedPriorSha = '898862ec05e40ec878939948e3066a387689a8c2'
    const latestFourthAbandonedPriorSha = 'd108cce929f38e84dc08d5b352952cec3c94b829'
    const latestFifthAbandonedPriorSha = 'fa69f0226e80d3d2453b2e42cf78e475d9c2d7b0'
    const latestSixthAbandonedPriorSha = 'd842995107ef2ad4234ebe755292a66dbbb0864b'
    const latestSixthAbandonedFinalSha = 'fb49898b0d22d7483689c7013da2881733651b61'
    const abandonedShas = [latestSixthAbandonedPriorSha, latestSixthAbandonedFinalSha, latestFifthAbandonedPriorSha, latestFourthAbandonedPriorSha, latestThirdAbandonedPriorSha, thirdNodeExactAbandonedPriorSha, thirdNodeExactAbandonedFinalSha, thirdOwnerRenewalAbandonedPriorSha, thirdForwardAbandonedPriorSha, thirdForwardAbandonedFinalSha, secondForwardAbandonedPriorSha,firstForwardAbandonedPriorSha,initialAbandonedPriorSha, revisedAbandonedPriorSha, abandonedFinalSha,
      portabilityAbandonedPriorSha, portabilityAbandonedFinalSha,
      secretguardAbandonedPriorSha, secretguardAbandonedFinalSha,
      governanceAbandonedPriorSha, governanceAbandonedFinalSha,
      nativeCompatAbandonedPriorSha, nativeCompatAbandonedFinalSha,
      fastCacheAbandonedPriorSha, fastCacheAbandonedFinalSha,
      bundleContextAbandonedPriorSha, bundleContextAbandonedFinalSha,
      deployRaceAbandonedPriorSha, deployRaceAbandonedFinalSha,
      bookFontsAbandonedPriorSha, bookFontsAbandonedFinalSha, mapLockAbandonedPriorSha]
    const livePriorSha = 'd'.repeat(40)
    expect(() => native.validateCurrentSourceRoots(candidate, livePriorSha)).not.toThrow()
    for (const sha of abandonedShas) {
      expect(() => native.validateCurrentSourceRoots(sha, livePriorSha)).toThrow()
      expect(() => native.validateCurrentSourceRoots(candidate, sha)).toThrow()
      expect(() => native.validateNativeContextShape({ ...env, MT_PRE_PUSH_RANGES: '\n'+v29Sha+' '+v29Sha+' '+sha },
        expected.owner_root, { ...expected, candidate: sha })).toThrow()
    }
    expect(() => native.validateCurrentSourceRoots(candidate, candidate)).toThrow()
    expect(() => native.validateCurrentSourceRoots(candidate, v29Sha)).toThrow()
  })
  it('requires exact remote V29 main and owner, rejects busy or unrelated refs', () => {
    const raw = v29Sha+'\trefs/heads/main\n'+token+'\trefs/release/owner'
    expect(() => native.parseRemote(raw, candidate, token, 'native-before-push')).not.toThrow()
    expect(() => native.parseRemote(raw+'\n'+candidate+'\trefs/release/busy', candidate, token, 'native-before-push')).toThrow()
    expect(() => native.parseRemote(raw.replace(v29Sha, candidate), candidate, token, 'native-before-push')).toThrow()
    expect(() => native.parseRemote(raw, candidate, token, 'production-before-deploy')).toThrow()
    const pushed = raw.replace(v29Sha, candidate), busy = 'd'.repeat(40)
    expect(() => native.parseRemote(raw, candidate, token, 'ordinary')).not.toThrow()
    expect(() => native.parseRemote(pushed, candidate, token, 'ordinary')).not.toThrow()
    expect(native.parseRemote(pushed+'\n'+busy+'\trefs/release/busy', candidate, token, 'ordinary')['refs/release/busy']).toBe(busy)
    expect(() => native.parseRemote(raw+'\n'+busy+'\trefs/release/busy', candidate, token, 'ordinary')).toThrow()
    expect(() => native.parseRemote(pushed+'\n'+candidate+'\trefs/release/busy', candidate, token, 'ordinary')).toThrow()
    expect(() => native.parseRemote(pushed+'\n'+busy+'\trefs/heads/another', candidate, token, 'ordinary')).toThrow()
  })
  it('preserves direct Git/GH safe output while verifier child regenerates exact self-generated controls', () => {
    const safe = { PATH: '/usr/bin:/bin', GIT_OPTIONAL_LOCKS: '0', GIT_PAGER: 'cat', GH_PAGER:'cat', GH_PROMPT_DISABLED: '1',
      GIT_NO_REPLACE_OBJECTS: '1', GIT_TERMINAL_PROMPT: '0', GH_NO_UPDATE_NOTIFIER: '1', GH_NO_EXTENSION_UPDATE_NOTIFIER: '1' }
    expect(native.verifierChildEnvironment(safe)).toEqual({ PATH:safe.PATH, GIT_OPTIONAL_LOCKS:'0', GIT_PAGER:'cat', GH_PAGER:'cat', GH_PROMPT_DISABLED:'1' })
    expect(safe.GIT_NO_REPLACE_OBJECTS).toBe('1')
    expect(() => native.verifierChildEnvironment({...safe, GIT_NO_REPLACE_OBJECTS:'0'})).toThrow()
  })
  it('only admits the ordinary actual empty-tree parentless busy marker', () => {
    const busy = 'd'.repeat(40)
    const raw = ['tree 4b825dc642cb6eb9a060e54bf8d69288fbee4904', 'author Fixture <f@example.test> 1 +0000',
      'committer Fixture <f@example.test> 1 +0000', '', 'выкат web '+candidate.slice(0,9), '', '12345678-1234-4234-8234-123456789abc'].join('\n')
    expect(() => native.validateBusyCommit(raw, busy, busy, 'commit', candidate)).not.toThrow()
    expect(() => native.validateBusyCommit(raw, busy, busy+' '+candidate, 'commit', candidate)).toThrow()
    expect(() => native.validateBusyCommit(raw.replace('выкат web','unrelated'), busy, busy, 'commit', candidate)).toThrow()
    expect(() => native.validateBusyCommit(raw, busy, busy, 'commit', token)).toThrow()
  })
})
