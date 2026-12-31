/** @jest-environment node */
export {}
const bridge = require('../../scripts/lib/reviewedNumericV29SourceBridge')
const { createHash } = require('node:crypto')
const hash = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex')
describe('prior-proof to exact pin-only source bridge', () => {
  const v29Sha = '2cc5b84b987c8bb096632f760e71d3ac347fb1f4'
  const priorProofSha = 'a'.repeat(40), priorProofTree = 'b'.repeat(40), currentSha = 'c'.repeat(40), currentTree = 'd'.repeat(40)
  const priorModule = Buffer.from(bridge.PIN_NAMES.map((n: string) => n === 'CURRENT_ALLOWED_PATHS' ? 'const CURRENT_ALLOWED_PATHS = Object.freeze([])' : 'const '+n+' = null').join('\n')+'\nfunction immutable() { return 1 }\n')
  const ref = '7d044735034360eacc0f9839a2f58354155c8b55ac14caaa006500042deb9373'
  const priorTransition = Buffer.from(JSON.stringify({ schema: 'reviewed-v29-successor-proof-base-placeholder-v1',
    status: 'HOLD_OBSERVATION_BASE_ONLY', previous_main: v29Sha, reference_sha256: ref }))
  const finalTransition = Buffer.from(JSON.stringify({ proof_base_sha: priorProofSha, proof_base_tree: priorProofTree }))
  const pinValues: Record<string, unknown> = Object.fromEntries(bridge.PIN_NAMES.map((name: string) => [name, 'fixture']))
  pinValues.CURRENT_REVIEW_SHA256 = hash(finalTransition)
  pinValues.CURRENT_NATIVE_CONTEXT = { owner_root: '/fixture/owner' }
  pinValues.CURRENT_ALLOWED_PATHS = ['fixture/path']
  pinValues.CURRENT_PROOF_BASE_SHA = priorProofSha
  pinValues.CURRENT_PROOF_BASE_TREE = priorProofTree
  pinValues.CURRENT_PRIOR_MODULE_SHA256 = hash(priorModule)
  const currentModule = bridge.renderPinOnlySource(priorModule, pinValues)
  const policyTree = 'e'.repeat(64), priorPolicyTree = 'f'.repeat(64)
  const finalPolicy = Buffer.from(JSON.stringify({ release_tree_sha256: policyTree, reference_sha256: ref }))
  const priorPolicy = Buffer.from(JSON.stringify({ release_tree_sha256: priorPolicyTree, reference_sha256: ref }))
  const shape = { priorProofSha, priorProofTree, priorParents: [priorProofSha, v29Sha], currentSha, currentTree,
    currentParents: [currentSha, v29Sha], changedPaths: bridge.BRIDGE_PATHS, priorModule, currentModule, pinValues,
    priorTransition, priorPolicy, finalTransition, finalPolicy, approvedPriorModuleSha256: hash(priorModule), approvedTransitionSha256: hash(finalTransition),
    actualPriorPolicyTreeFingerprint: priorPolicyTree, actualPolicyTreeFingerprint: policyTree }
  it('only accepts deterministic pin rendering and exact allowed bridge paths', () => {
    expect(() => bridge.validateBridgeShape(shape)).not.toThrow()
    expect(() => bridge.validateBridgeShape({...shape, priorTransition: finalTransition})).toThrow()
    expect(() => bridge.validateBridgeShape({...shape, actualPriorPolicyTreeFingerprint: policyTree})).toThrow()
    expect(() => bridge.validateBridgeShape({ ...shape, changedPaths: [...shape.changedPaths, 'app/index.tsx'] })).toThrow()
    expect(() => bridge.validateBridgeShape({ ...shape, currentModule: Buffer.from(currentModule.toString().replace('return 1','return 2')) })).toThrow()
    expect(() => bridge.validateBridgeShape({ ...shape, currentParents: [currentSha, priorProofSha] })).toThrow()
    expect(() => bridge.renderPinOnlySource(priorModule, { ...pinValues, CURRENT_NATIVE_CONTEXT: { candidate: currentSha } })).toThrow()
  })
  it('forward bridge requires both direct parents and the exact HOLD placeholder', () => {
    const parentSha = '8291247a5908cd55c71e8fa850a87eb4d61ab4f2'
    const forward = {...shape, parentSha, priorParents: [priorProofSha, parentSha], currentParents: [currentSha, parentSha], priorTransition: Buffer.from(JSON.stringify({schema: 'reviewed-v29-successor-proof-base-placeholder-v1', status: 'HOLD_OBSERVATION_BASE_ONLY', previous_main: parentSha, reference_sha256: ref}))}
    expect(() => bridge.validateBridgeShape(forward)).not.toThrow()
    expect(() => bridge.validateBridgeShape({...forward, currentParents: shape.currentParents})).toThrow()
    expect(() => bridge.validateBridgeShape({...forward, priorTransition: shape.priorTransition})).toThrow()
    const secondParentSha = 'aeabb62fb9762d4a8e19320dafbeb3f0da1e953f'
    const second = {...forward,parentSha:secondParentSha,priorParents:[priorProofSha,secondParentSha],currentParents:[currentSha,secondParentSha],priorTransition:Buffer.from(JSON.stringify({schema:'reviewed-v29-successor-proof-base-placeholder-v1',status:'HOLD_OBSERVATION_BASE_ONLY',previous_main:secondParentSha,reference_sha256:ref}))}
    expect(() => bridge.validateBridgeShape(second)).not.toThrow()
    expect(() => bridge.validateBridgeShape({...second,priorParents:forward.priorParents})).toThrow()
    expect(() => bridge.validateBridgeShape({...second,priorTransition:forward.priorTransition})).toThrow()
    const thirdParentSha = '1fed147c347b23a3a049fc2cab7b25271ee42e80'
    const third = {...second,parentSha:thirdParentSha,priorParents:[priorProofSha,thirdParentSha],currentParents:[currentSha,thirdParentSha],priorTransition:Buffer.from(JSON.stringify({schema:'reviewed-v29-successor-proof-base-placeholder-v1',status:'HOLD_OBSERVATION_BASE_ONLY',previous_main:thirdParentSha,reference_sha256:ref}))}
    expect(()=>bridge.validateBridgeShape(third)).not.toThrow()
    expect(()=>bridge.validateBridgeShape({...third,priorParents:second.priorParents})).toThrow()
    expect(()=>bridge.validateBridgeShape({...third,priorTransition:second.priorTransition})).toThrow()
    const fourthParentSha = '176842cde5d4c2b155d5e397784b77a7b4a8d3d6'
    const fourth = {...third,parentSha:fourthParentSha,priorParents:[priorProofSha,fourthParentSha],currentParents:[currentSha,fourthParentSha],priorTransition:Buffer.from(JSON.stringify({schema:'reviewed-v29-successor-proof-base-placeholder-v1',status:'HOLD_OBSERVATION_BASE_ONLY',previous_main:fourthParentSha,reference_sha256:ref}))}
    expect(()=>bridge.validateBridgeShape(fourth)).not.toThrow()
    expect(()=>bridge.validateBridgeShape({...fourth,priorParents:third.priorParents})).toThrow()
    expect(()=>bridge.validateBridgeShape({...fourth,priorTransition:third.priorTransition})).toThrow()
    const fifthParentSha = '021f7adbd1915ad25ee76d3f92ab629258081cdb'
    const fifth = {...fourth,parentSha:fifthParentSha,priorParents:[priorProofSha,fifthParentSha],currentParents:[currentSha,fifthParentSha],priorTransition:Buffer.from(JSON.stringify({schema:'reviewed-v29-successor-proof-base-placeholder-v1',status:'HOLD_OBSERVATION_BASE_ONLY',previous_main:fifthParentSha,reference_sha256:ref}))}
    expect(()=>bridge.validateBridgeShape(fifth)).not.toThrow()
    expect(()=>bridge.validateBridgeShape({...fifth,priorParents:fourth.priorParents})).toThrow()
    expect(()=>bridge.validateBridgeShape({...fifth,priorTransition:fourth.priorTransition})).toThrow()
    const sixthParentSha = 'ba02692e8d73b5b6591da33cba06bb58845979a8'
    const sixth = {...fifth,parentSha:sixthParentSha,priorParents:[priorProofSha,sixthParentSha],currentParents:[currentSha,sixthParentSha],priorTransition:Buffer.from(JSON.stringify({schema:'reviewed-v29-successor-proof-base-placeholder-v1',status:'HOLD_OBSERVATION_BASE_ONLY',previous_main:sixthParentSha,reference_sha256:ref}))}
    expect(()=>bridge.validateBridgeShape(sixth)).not.toThrow()
    expect(()=>bridge.validateBridgeShape({...sixth,priorParents:fifth.priorParents})).toThrow()
    expect(()=>bridge.validateBridgeShape({...sixth,priorTransition:fifth.priorTransition})).toThrow()
  })
  it('external readback binds actual final SHA/tree separately and rejects old or stale evidence', () => {
    const ownerToken = 'f'.repeat(40), priorDigest = '9'.repeat(64)
    const priorReview = { prepared_by: 'fixture author', reviewed_by: 'fixture reviewer' }
    const now = Date.parse('2026-12-31T02:20:00Z')
    const actual = { ...shape, ownerToken }
    const value = { schema: 'reviewed-v29-successor-external-final-source-readback-v1',
      status: 'PASS_ACTUAL_FINAL_SOURCE_OBSERVATION_ONLY', prior_sha: priorProofSha, prior_tree: priorProofTree,
      final_sha: currentSha, final_tree: currentTree, bridge_paths: bridge.BRIDGE_PATHS,
      final_transition_sha256: shape.approvedTransitionSha256, final_policy_tree_sha256: policyTree,
      remote_main: v29Sha, owner_token: ownerToken, prepared_by: 'fixture author', reviewed_by: 'fixture reviewer',
      prior_review_sha256: priorDigest, observed_at: '2026-12-31T02:05:00Z', no_publication_claim: true }
    const window = { reviewed_at: '2026-12-31T02:00:00Z', expires_at: '2026-12-31T03:00:00Z' }
    expect(() => bridge.validateExternalFinalReadback(value, actual, window, priorReview, priorDigest, now)).not.toThrow()
    // The pinned prior reviewers and exact prior body cannot be replaced.
    expect(() => bridge.validateExternalFinalReadback({...value, final_sha: priorProofSha}, actual, window, priorReview, priorDigest, now)).toThrow()
    expect(() => bridge.validateExternalFinalReadback({...value, observed_at: '2026-12-31T03:00:01Z'}, actual, window, priorReview, priorDigest, now)).toThrow()
    expect(() => bridge.validateExternalFinalReadback({...value, prior_review_sha256: '8'.repeat(64)}, actual, window, priorReview, priorDigest, now)).toThrow()
    expect(() => bridge.validateExternalFinalReadback({...value, reviewed_by: 'different reviewer'}, actual, window, priorReview, priorDigest, now)).toThrow()
    expect(() => bridge.validateExternalFinalReadback({...value, observed_at: '2026-12-31T02:21:00Z'}, actual, window, priorReview, priorDigest, now)).toThrow()
    expect(() => bridge.validateExternalFinalReadback({...value, reviewed_by: value.prepared_by}, actual, window, priorReview, priorDigest, now)).toThrow()
  })

})
