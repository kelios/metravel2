'use strict'

const fs = require('node:fs')
const path = require('node:path')
const childProcess = require('node:child_process')
const { createHash } = require('node:crypto')
const POLICY = 'config/granular-numeric-policy.json'
const REFERENCE = 'config/granular-numeric-reference.json'
const ASYNC_DESCRIPTOR_EXPERIMENT = 'config/granular-async-descriptor-experiment.json'
const ASSISTANT_RELEASE_MODE = 'config/assistant-release-mode.json'
const FIRST_DISABLED_HISTORICAL_REFERENCE = '7d044735034360eacc0f9839a2f58354155c8b55ac14caaa006500042deb9373'
const THIRD_OFF_ONLY_REFERENCE_SHA256 = 'e35b6cfffae3f680df461fedf8d77a2b05eb2314a0d49dd2ce02ab81a3353a42'
const SECOND_OFF_ONLY_REFERENCE_SHA256 = '95315798919a6e6f1edab231759a2913d100d2efb44605076598dccbcc86157d'
const FIRST_OFF_ONLY_REFERENCE_SHA256 = 'c99a9ed8594b6ca7dbc7dd0b36149b1cd3d8bace4649910397c44b4ca8592b3f'
const SCHEMA = 'reviewed-stable-numeric-release-v1'
const hash = bytes => createHash('sha256').update(bytes).digest('hex')
const hex = (value, n) => typeof value === 'string' && value.length === n && /^[a-f0-9]+$/.test(value)
const assert = ok => { if (!ok) throw new Error('Unverified stable numeric release policy') }
const exact = (obj, keys) => obj && typeof obj === 'object' && !Array.isArray(obj)
  && Object.keys(obj).sort().join(',') === [...keys].sort().join(',')
const git = (root, args) => childProcess.execFileSync('git', args, {
  cwd: root, stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 256 * 1024 * 1024,
})
const readRegular = (file, max) => {
  const stat = fs.lstatSync(file)
  assert(stat.isFile() && stat.size <= max && fs.realpathSync(file) === path.resolve(file))
  const bytes = fs.readFileSync(file)
  assert(bytes.length === stat.size)
  return bytes
}

// Hash the entire committed Git tree's raw NUL-delimited entries, including
// path bytes, mode, object type and object ID. Exclude only the policy itself
// to avoid a circular hash; even unrelated source/config/docs changes require
// a new reviewed release policy. No environment-controlled path or exclusions.
function fingerprintReleaseTree(root, revision = 'HEAD') {
  const entries = git(root, ['ls-tree', '-r', '-z', revision])
  const digest = createHash('sha256')
  const policyPath = Buffer.from(POLICY)
  let start = 0
  for (let i = 0; i < entries.length; i++) {
    if (entries[i] !== 0) continue
    const row = entries.subarray(start, i)
    const tab = row.indexOf(9)
    assert(tab > 0)
    if (!row.subarray(tab + 1).equals(policyPath)) digest.update(entries.subarray(start, i + 1))
    start = i + 1
  }
  assert(start === entries.length && entries.length > 0)
  return digest.digest('hex')
}

const MAX_LINEAGE_RELEASES = 128
function policyHistory(root, revision = 'HEAD') {
  const output = git(root,['log','--full-history','--format=%H',`--max-count=${MAX_LINEAGE_RELEASES + 2}`,revision,'--',POLICY])
    .toString('utf8').trim()
  const items = output ? output.split('\n') : []
  assert(items.length <= MAX_LINEAGE_RELEASES + 1 && items.every(item => hex(item,40))
    && new Set(items).size === items.length)
  return items
}
function readCommittedPolicyAt(root, revision) {
  assert(hex(revision,40))
  for (const name of [POLICY,REFERENCE]) {
    const row = git(root,['ls-tree','-z',revision,'--',name]).toString('utf8')
    assert(/^100644 blob [a-f0-9]{40}\t[^\0]+\0$/.test(row)
      && row.endsWith(`\t${name}\0`))
  }
  const policyBytes = git(root,['show',`${revision}:${POLICY}`])
  const referenceBytes = git(root,['show',`${revision}:${REFERENCE}`])
  assert(policyBytes.length <= 16 * 1024 && referenceBytes.length <= 16 * 1024)
  const policy = JSON.parse(policyBytes)
  assert(exact(policy, ['schema', 'task', 'mode', 'release_tree_sha256', 'reference_sha256'])
    && policy.schema === SCHEMA && policy.task === 5353 && policy.mode === 'stable'
    && hex(policy.release_tree_sha256, 64) && hex(policy.reference_sha256, 64)
    && hash(referenceBytes) === policy.reference_sha256)
  return { policy, policyBytes, referenceBytes,
    bound: fingerprintReleaseTree(root,revision) === policy.release_tree_sha256 }
}
function validateCommittedPolicyAt(root, revision) {
  const result = readCommittedPolicyAt(root,revision)
  assert(result.bound)
  return result
}

// The experiment file is itself covered by the existing full-tree policy
// fingerprint (only POLICY is excluded). Read the exact committed revision,
// never an ambient flag, draft filesystem config or historical source flag.
// Call only after validateCommittedPolicyAt has verified this revision.
function readCommittedAsyncDescriptorExperiment(root, revision, binding) {
  assert(hex(revision,40) && binding.bound === true)
  const tracked = git(root,['ls-tree','-z',revision,'--',ASYNC_DESCRIPTOR_EXPERIMENT])
  if (!tracked.length) return false
  assert(/^100644 blob [a-f0-9]{40}\tconfig\/granular-async-descriptor-experiment\.json\0$/.test(tracked.toString('utf8')))
  const bytes = git(root,['show',`${revision}:${ASYNC_DESCRIPTOR_EXPERIMENT}`])
  assert(bytes.length > 0 && bytes.length <= 1024)
  const value = JSON.parse(bytes.toString('utf8'))
  assert(exact(value,['schema','task','mode','reference_sha256'])
    && value.schema === 'reviewed-async-descriptor-experiment-v1' && value.task === 5380
    && value.mode === 'stable-descriptor-slots'
    && value.reference_sha256 === hash(binding.referenceBytes))
  return true
}

// This first migration permits only explicit disabled mode. Removing a mode
// already present in Git or selecting any other value is not an enablement.
// A future enabled mode or OFF-only successor descriptor requires its own
// independently reviewed versioned protocol, never an ambient flag.
function readCommittedAssistantReleaseMode(root, revision, binding) {
  assert(hex(revision,40))
  const tracked = git(root,['ls-tree','-z',revision,'--',ASSISTANT_RELEASE_MODE])
  if (!tracked.length) {
    assert(!git(root,['log','--full-history','--format=%H','--max-count=1',revision,'--',ASSISTANT_RELEASE_MODE]).toString('utf8').trim())
    return 'legacy-paired'
  }
  assert(/^100644 blob [a-f0-9]{40}\tconfig\/assistant-release-mode\.json\0$/.test(tracked.toString('utf8')))
  assert(binding && binding.bound === true && binding.referenceBytes)
  const bytes = git(root,['show',`${revision}:${ASSISTANT_RELEASE_MODE}`])
  assert(bytes.length > 0 && bytes.length <= 1024)
  const value = JSON.parse(bytes)
  assert(exact(value,['schema','task','mode','reference_sha256']) && value.task===5353 && value.mode==='disabled')
  if(value.schema==='reviewed-assistant-release-mode-v2'){
    assert(([FIRST_OFF_ONLY_REFERENCE_SHA256,SECOND_OFF_ONLY_REFERENCE_SHA256,THIRD_OFF_ONLY_REFERENCE_SHA256].includes(value.reference_sha256)
      || require('./reviewedNumericOffHistory').hasReference(value.reference_sha256)) && hash(binding.referenceBytes)===value.reference_sha256)
    require('./granularNumericLineage').offOnlyDescriptorShape(JSON.parse(binding.referenceBytes))
    return value.mode
  }
  assert(value.schema === 'reviewed-assistant-release-mode-v1'
    && value.reference_sha256 === FIRST_DISABLED_HISTORICAL_REFERENCE
    && hash(binding.referenceBytes) === FIRST_DISABLED_HISTORICAL_REFERENCE)
  // The first disabled source retains the genuine historical paired v2 input.
  // An OFF-only successor needs a new reviewed descriptor implementation.
  assert(JSON.parse(binding.referenceBytes).schema === 'reviewed-stable-numeric-lineage-v2')
  return value.mode
}

function assertAssistantBuildMode(root, context, binding) {
  const mode = readCommittedAssistantReleaseMode(root,context.source_sha,binding || validateCommittedPolicyAt(root,context.source_sha))
  if (mode === 'disabled') assert(context.flags?.EXPO_PUBLIC_AI_ASSISTANT === '<unset>')
  return mode
}

// Verify the actual compiler launch, not merely an earlier sanitized claim.
// This helper receives mode only from the committed-policy reader above.
function assertAssistantCompilerActual(root, context, resolved, mode) {
  assert(hex(context.source_sha,40) && git(root,['rev-parse','HEAD']).toString('utf8').trim() === context.source_sha)
  assert(['disabled','legacy-paired'].includes(mode))
  if (mode === 'disabled') assert(context.flags?.EXPO_PUBLIC_AI_ASSISTANT === '<unset>'
    && resolved && resolved.effective && resolved.childEnv
    && !Object.hasOwn(resolved.effective,'EXPO_PUBLIC_AI_ASSISTANT')
    && !Object.hasOwn(resolved.childEnv,'EXPO_PUBLIC_AI_ASSISTANT'))
}

// Early preflight for an exact resolved Git commit, not the operator checkout.
// This proves only committed source binding. The canonical build must still
// verify archives, allocator lineage, compiler context, budgets and bytes.
function validateCommittedReleasePolicy(root, revision) {
  try {
    assert(hex(revision,40))
    const tracked = git(root,['ls-tree','-z',revision,'--',POLICY])
    if (!tracked.length) {
      assert(policyHistory(root,revision).length === 0)
      assert(readCommittedAssistantReleaseMode(root,revision) === 'legacy-paired')
      return null
    }
    const binding = validateCommittedPolicyAt(root,revision)
    readCommittedAsyncDescriptorExperiment(root,revision,binding)
    readCommittedAssistantReleaseMode(root,revision,binding)
    return binding.policy
  } catch {
    throw new Error('Unverified stable numeric release policy')
  }
}


// Cheap, necessary checks only. The canonical verifier still authenticates
// each archive, publication proof, ledger and raw emitted bytes in Metro.
// This diagnostic neither enrolls nor repairs policy/lineage.
class ReleasePrerequisiteError extends Error {
  constructor(code, revision, variant) {
    super(`Unverified stable numeric release policy [${code} ${revision.slice(0,9)}${variant ? ` ${variant}` : ""}]`)
  }
}
// Only the exact ordered independently proven unpublished transport chain can
// be crossed by the current OFF candidate. No member is a published archive anchor.
function assertVerifiedSecondOffTransportParent(root,revision,binding,facts,skipped) {
  const verifier=require('./reviewedNumericOffOnlyCurrentTransition193e')
  const anchor=require('./reviewedNumericAcceptedOffAnchor193e')
  verifier.assertVerifiedCurrentOffOnlyDependencyContext(facts)
  const transports=verifier.assertVerifiedUnpublishedTransportParents(facts)
  const chain=verifier.TRANSPORT_PARENT_CHAIN
  const latestTransportSha='2f6aacea4e6ec0876dd52d872f9885c9506e5856', middleTransportSha='d8eb7bac704cfae9b4c7e0befd6d054c11bbdabf', earlierTransportSha='3cdd5fbecb7864e2017c4d3f945f8d8e31b4ad7e'
  assert(Array.isArray(chain)&&chain.length===3&&chain[0].sourceSha===verifier.TRANSPORT_PARENT_SHA
    &&chain[0].sourceTree===verifier.TRANSPORT_PARENT_TREE
    &&chain[0].sourceSha===latestTransportSha
    &&chain[1].sourceSha===middleTransportSha&&chain[2].sourceSha===earlierTransportSha
    &&Array.isArray(transports)&&transports.length===chain.length
    &&facts.sourceSha===revision&&facts.baseSha===anchor.ANCHOR_SHA
    &&facts.sourceTree===git(root,['rev-parse',`${revision}^{tree}`]).toString().trim()
    &&Array.isArray(skipped)&&skipped.length===chain.length
    &&skipped.every((sha,i)=>sha===chain[i].sourceSha)&&binding.bound===true)
  let child=revision
  for(let i=0;i<chain.length;i++){
    const {sourceSha:sha,sourceTree:tree}=chain[i],transport=transports[i]
    const parent=chain[i+1]?.sourceSha??anchor.ANCHOR_SHA
    assert(transport.historyOnly===true&&transport.sourceSha===sha&&transport.sourceTree===tree
      &&transport.acceptedAnchorSha===anchor.ANCHOR_SHA
      &&git(root,['rev-list','--parents','-n1',child]).toString().trim()===`${child} ${sha}`
      &&git(root,['rev-list','--parents','-n1',sha]).toString().trim()===`${sha} ${parent}`
      &&git(root,['rev-parse',`${sha}^{tree}`]).toString().trim()===tree)
    const candidate=validateCommittedPolicyAt(root,sha)
    assert(candidate.bound===true&&candidate.referenceBytes.equals(binding.referenceBytes)
      &&hash(candidate.referenceBytes)===SECOND_OFF_ONLY_REFERENCE_SHA256)
    child=sha
  }
  return true
}
// The third accepted OFF release is the direct current predecessor. The old
// transport commits are admissible only as the already verified historical
// segment of that accepted anchor, never as current unpublished parents.
function assertVerifiedThirdOffDirectParent(root,revision,binding,facts,skipped) {
  const verifier=require('./reviewedNumericOffOnlyCurrentTransition693161')
  const anchor=require('./reviewedNumericAcceptedOffAnchor693161')
  verifier.assertVerifiedCurrentOffOnlyDependencyContext(facts)
  const transports=verifier.assertVerifiedUnpublishedTransportParents(facts)
  assert(Array.isArray(transports)&&transports.length===0&&Array.isArray(skipped)&&skipped.length===0
    &&facts.sourceSha===revision&&facts.baseSha===anchor.ANCHOR_SHA&&facts.baseTree===anchor.ANCHOR_TREE
    &&facts.sourceTree===git(root,['rev-parse',`${revision}^{tree}`]).toString().trim()
    &&git(root,['rev-list','--parents','-n1',revision]).toString().trim()===`${revision} ${anchor.ANCHOR_SHA}`
    &&binding.bound===true&&hash(binding.referenceBytes)===THIRD_OFF_ONLY_REFERENCE_SHA256
    &&facts.acceptedAnchor.historicalAnchor===facts.historicalAnchor
    &&hash(anchor.observedMarkerForAcceptedAnchor(facts.acceptedAnchor))===JSON.parse(binding.referenceBytes).published_marker_sha256)
  return true
}
function validateCommittedReleasePreflight(root, revision) {
  const policy = validateCommittedReleasePolicy(root, revision)
  if (!policy) return null
  try {
    let binding = validateCommittedPolicyAt(root, revision)
    let descriptor = JSON.parse(binding.referenceBytes)
    const v2 = "reviewed-stable-numeric-lineage-v2"
    // Earlier seed formats remain the canonical verifier's responsibility.
    const v3=require('./granularNumericLineage').OFF_ONLY_SCHEMA
    const offOnly=descriptor.schema===v3
    if (descriptor.schema !== v2 && !offOnly) return policy
    let history = policyHistory(root, revision)
    assert(history[0] === revision)
    let index = 0
    const canonicalRoot = fs.realpathSync(root)
    const artifactRoot = path.join(canonicalRoot, ".codex-temp/deploy")
    const need = (name, sha, variant) => {
      try {
        const info = fs.lstatSync(name)
        assert(info.isFile() && fs.realpathSync(name) === path.resolve(name))
      } catch {
        throw new ReleasePrerequisiteError("MISSING_ARCHIVE", sha, variant)
      }
    }
    let offDescriptor=offOnly ? descriptor : null
    const anchor=offOnly ? require('./reviewedNumericAcceptedOffAnchor4830') : null
    const extended=offOnly&&require('./reviewedNumericOffHistory').hasReference(hash(binding.referenceBytes))
    const thirdAnchor=offOnly&&(extended||descriptor.release_sha===require('./reviewedNumericAcceptedOffAnchor693161').ANCHOR_SHA)?require('./reviewedNumericAcceptedOffAnchor693161'):null
    const secondAnchor=offOnly&&(thirdAnchor||descriptor.release_sha===require('./reviewedNumericAcceptedOffAnchor193e').ANCHOR_SHA)?require('./reviewedNumericAcceptedOffAnchor193e'):null
    const currentVerifier=extended?require('./reviewedNumericOffHistory').currentVerifier(root,revision):offOnly?(thirdAnchor?require('./reviewedNumericOffOnlyCurrentTransition693161'):secondAnchor?require('./reviewedNumericOffOnlyCurrentTransition193e'):require('./reviewedNumericOffOnlyCurrentTransition4830')):null
    // Fail before Metro on the new current source/owner/install/closure proof.
    // The historical anchor brand returned by that genuine current verifier
    // is reused only for this exact old link; no second historical readback.
    const offCurrent=offOnly ? currentVerifier.verifyCurrentOffOnlyDependencyContext({root,canonicalRoot,currentSha:revision,currentBinding:binding}) : null
    let thirdFacts
    if(offOnly){
      require('./granularNumericLineage').offOnlyDescriptorShape(descriptor)
      if(thirdAnchor){
        if(extended){
          const proof=require('./reviewedNumericOffHistory').steps(root,revision,binding,offCurrent)
          for(const sha of proof.gitPath)assert(history[++index]===sha)
          for(const link of proof.links){
            const d=link.descriptor
            const archive=path.join(artifactRoot,'bundle-artifacts',d.assistant_off.archive)
            need(path.join(archive,'manifest.json'),d.release_sha,'assistant-off')
            need(path.join(archive,'client/.build-source.json'),d.release_sha,'assistant-off')
            need(path.join(artifactRoot,d.published_log_name),d.release_sha)
          }
          binding=proof.binding
          descriptor=JSON.parse(binding.referenceBytes)
          thirdFacts=proof.third
        }else{
          assertVerifiedThirdOffDirectParent(root,revision,binding,offCurrent,[])
          thirdFacts=offCurrent.acceptedAnchor
        }
        const thirdIndex=index+1
        assert(history[thirdIndex]===thirdAnchor.ANCHOR_SHA&&descriptor.release_sha===thirdAnchor.ANCHOR_SHA)
        const archive=path.join(artifactRoot,'bundle-artifacts',descriptor.assistant_off.archive)
        need(path.join(archive,'manifest.json'),thirdAnchor.ANCHOR_SHA,'assistant-off');need(path.join(archive,'client/.build-source.json'),thirdAnchor.ANCHOR_SHA,'assistant-off');need(path.join(artifactRoot,descriptor.published_log_name),thirdAnchor.ANCHOR_SHA)
        binding=validateCommittedPolicyAt(root,thirdAnchor.ANCHOR_SHA);assert(hash(binding.referenceBytes)===descriptor.previous_reference_sha256);descriptor=JSON.parse(binding.referenceBytes);index=thirdIndex
      }
      if(secondAnchor){
        const secondIndex=history.indexOf(secondAnchor.ANCHOR_SHA,index+1);assert(secondIndex>index&&descriptor.release_sha===secondAnchor.ANCHOR_SHA)
        if(thirdAnchor){
          assert(JSON.stringify(history.slice(index+1,secondIndex))===JSON.stringify(thirdAnchor.TRANSPORT_CHAIN))
        }else assertVerifiedSecondOffTransportParent(root,revision,binding,offCurrent,history.slice(1,secondIndex))
        currentVerifier.assertVerifiedCurrentOffOnlyDependencyContext(offCurrent)
        const acceptedSecond=thirdAnchor?thirdFacts.historicalAnchor:offCurrent.acceptedAnchor
        assert(acceptedSecond.sourceSha===secondAnchor.ANCHOR_SHA&&hash(secondAnchor.observedMarkerForAcceptedAnchor(acceptedSecond))===descriptor.published_marker_sha256)
        const archive=path.join(artifactRoot,'bundle-artifacts',descriptor.assistant_off.archive)
        need(path.join(archive,'manifest.json'),secondAnchor.ANCHOR_SHA,'assistant-off');need(path.join(archive,'client/.build-source.json'),secondAnchor.ANCHOR_SHA,'assistant-off');need(path.join(artifactRoot,descriptor.published_log_name),secondAnchor.ANCHOR_SHA)
        binding=validateCommittedPolicyAt(root,secondAnchor.ANCHOR_SHA);assert(hash(binding.referenceBytes)===descriptor.previous_reference_sha256);descriptor=JSON.parse(binding.referenceBytes);offDescriptor=descriptor;index=secondIndex
      }
      const previousIndex=history.indexOf(anchor.ANCHOR_SHA,index+1)
      assert(previousIndex>index && descriptor.release_sha===anchor.ANCHOR_SHA)
      for(const skippedSha of history.slice(index+1,previousIndex)){const candidate=readCommittedPolicyAt(root,skippedSha);if(candidate.bound)throw new ReleasePrerequisiteError('SKIPPED_BOUND',skippedSha);assert(candidate.referenceBytes.equals(binding.referenceBytes))}
      const archive=path.join(artifactRoot,'bundle-artifacts',descriptor.assistant_off.archive)
      need(path.join(archive,'manifest.json'),anchor.ANCHOR_SHA,'assistant-off')
      need(path.join(archive,'client/.build-source.json'),anchor.ANCHOR_SHA,'assistant-off')
      need(path.join(artifactRoot,descriptor.published_log_name),anchor.ANCHOR_SHA)
      binding=validateCommittedPolicyAt(root,anchor.ANCHOR_SHA);assert(hash(binding.referenceBytes)===descriptor.previous_reference_sha256)
      descriptor=JSON.parse(binding.referenceBytes);index=previousIndex
      assert(descriptor.schema===v2&&descriptor.release_sha===anchor.BASE_SHA)
    }
    while (descriptor.schema === v2) {
      const previous = descriptor.release_sha
      assert(hex(previous,40))
      const previousIndex = history.indexOf(previous,index+1)
      assert(previousIndex > index)
      let skipped = history.slice(index+1, previousIndex)
      const publishedLoss = require('./reviewedNumericPublishedLoss')
      if (skipped[0] === publishedLoss.SOURCE_SHA) {
        publishedLoss.readReviewedPublishedLoss({root,canonicalRoot,history:skipped,
          currentBinding:binding,previousSha:previous,currentSha:history[index]})
        skipped = skipped.slice(1)
      }
      const recovery = require('./reviewedNumericUnpublishedAssignments')
      const recovery795d = require('./reviewedNumericUnpublished795d')
      const recovery809d = require('./reviewedNumericUnpublished809d')
      const recovery1c1e = require('./reviewedNumericUnpublished1c1e')
      const recovery7808 = require('./reviewedNumericUnpublished7808')
      const recoveryC67 = require('./reviewedNumericC67UaRecovery')
      const recoveryV29 = require('./reviewedNumericUnpublishedV29Successor')
      if (recoveryV29.isRecoverySegment(skipped)) {
        if(offOnly && history[index]===anchor.ANCHOR_SHA){
          currentVerifier.assertVerifiedCurrentOffOnlyDependencyContext(offCurrent)
          const historical=thirdAnchor?thirdFacts.historicalAnchor.historicalAnchor:secondAnchor?offCurrent.historicalAnchor:offCurrent.acceptedAnchor
          assert(previous===anchor.BASE_SHA && historical.sourceSha===anchor.ANCHOR_SHA && historical.previousSha===previous
            && hash(anchor.observedMarkerForAcceptedAnchor(historical))===offDescriptor.published_marker_sha256)
        }
        else recoveryV29.verifyReviewedUnpublishedV29Successor({root,canonicalRoot,history:skipped,
          currentBinding:binding,previousSha:previous,currentSha:history[index]})
      } else if (recoveryC67.isRecoverySegment(skipped)) {
        recoveryC67.verifyReviewedUnpublishedC67({root,canonicalRoot,history:skipped,
          currentBinding:binding,previousSha:previous,currentSha:history[index]})
      } else if (recovery7808.isRecoverySegment(skipped)) {
        recovery7808.verifyReviewedUnpublished7808({root,canonicalRoot,history:skipped,
          currentBinding:binding,previousSha:previous,currentSha:history[index]})
      } else if (recovery1c1e.isRecoverySegment(skipped)) {
        recovery1c1e.verifyReviewedUnpublished1c1e({root,canonicalRoot,history:skipped,
          currentBinding:binding,previousSha:previous,currentSha:history[index]})
      } else if (recovery809d.isRecoverySegment(skipped)) {
        recovery809d.verifyReviewedUnpublished809d({root,canonicalRoot,history:skipped,
          currentBinding:binding,previousSha:previous,currentSha:history[index]})
      } else if (recovery795d.isRecoverySegment(skipped)) {
        recovery795d.verifyReviewedUnpublished795d({root,canonicalRoot,history:skipped,
          currentBinding:binding,previousSha:previous,currentSha:history[index]})
      } else if (recovery.isRecoverySegment(skipped, previous)) {
        // Use the canonical verifier's exact historical exception, including
        // its committed record and private authenticated registry proof.
        recovery.verifyReviewedUnpublishedAssignments({root,canonicalRoot,history:skipped,
          currentBinding:binding,previousSha:previous,currentSha:history[index]})
        history = recovery.reconcileReviewedSideHistory(root,canonicalRoot,history)
      } else {
        for (const skippedSha of skipped) {
          const candidate = readCommittedPolicyAt(root, skippedSha)
          // Missing archived publication is not proof of non-publication.
          if (candidate.bound) throw new ReleasePrerequisiteError("SKIPPED_BOUND", skippedSha)
          assert(candidate.referenceBytes.equals(binding.referenceBytes))
        }
      }
      const previousBinding = validateCommittedPolicyAt(root, previous)
      assert(hash(previousBinding.referenceBytes) === descriptor.previous_reference_sha256)
      for (const variant of ["assistant-off", "assistant-on"]) {
        const row = descriptor.variants?.[variant]
        assert(row?.source_sha === previous && typeof row.archive === "string"
          && new RegExp(`^${previous}-[0-9]{8}T[0-9]{9}Z-[0-9]+$`).test(row.archive))
        const archive = path.join(artifactRoot, "bundle-artifacts", row.archive)
        need(path.join(archive, "manifest.json"), previous, variant)
        if (variant === "assistant-off") need(path.join(archive, "published-marker.json"), previous, variant)
      }
      assert(typeof descriptor.published_log_name === "string"
        && new RegExp(`^prod-${previous.slice(0,9)}-[0-9]{8}T[0-9]{6}Z\\.log$`).test(descriptor.published_log_name))
      need(path.join(artifactRoot, descriptor.published_log_name), previous)
      binding = previousBinding
      descriptor = JSON.parse(binding.referenceBytes)
      index = previousIndex
    }
    return policy
  } catch (error) {
    if (error instanceof ReleasePrerequisiteError) throw error
    throw new ReleasePrerequisiteError("LINEAGE_METADATA", revision)
  }
}

function readStableNumericPolicy(root) {
  try {
    root = fs.realpathSync(root)
    const tracked = git(root, ['ls-tree', '-z', 'HEAD', '--', POLICY])
    const file = path.join(root, POLICY)
    if (tracked.length === 0) {
      // An absent tracked policy is the legacy contract; an untracked or
      // dangling substitute must not silently activate or disable release mode.
      try { fs.lstatSync(file) } catch (error) {
        if (error?.code === 'ENOENT') {
          // Once a committed stable policy exists, deleting it cannot reset
          // the allocator or allow a later legacy release to recycle slots.
          assert(policyHistory(root).length === 0)
          return null
        }
        throw error
      }
      assert(false)
    }
    assert(/^100644 blob [a-f0-9]{40}\tconfig\/granular-numeric-policy\.json\0$/.test(tracked.toString('utf8')))
    assert(git(root, ['status', '--porcelain']).length === 0)
    const policyBytes = readRegular(file, 16 * 1024)
    assert(policyBytes.equals(git(root, ['show', `HEAD:${POLICY}`])))
    const policy = JSON.parse(policyBytes)
    assert(exact(policy, ['schema', 'task', 'mode', 'release_tree_sha256', 'reference_sha256'])
      && policy.schema === SCHEMA && policy.task === 5353 && policy.mode === 'stable'
      && hex(policy.release_tree_sha256, 64) && hex(policy.reference_sha256, 64)
      && fingerprintReleaseTree(root) === policy.release_tree_sha256)
    const referenceBytes = readRegular(path.join(root, REFERENCE), 16 * 1024)
    assert(referenceBytes.equals(git(root, ['show', `HEAD:${REFERENCE}`]))
      && hash(referenceBytes) === policy.reference_sha256)
    return { ...policy, sha256: hash(policyBytes) }
  } catch {
    // No local paths, private values or rejected input bytes in diagnostics.
    throw new Error('Unverified stable numeric release policy')
  }
}

function resolveNumericReplayMode(root) {
  // Ordinary dev/native exports retain their old allocator. Real production
  // has a canonical run ID; its prepublication gate requires the actual
  // checked-in policy even if a caller omitted the canonical run identity.
  const policy = hex(process.env.BUNDLE_BUDGET_RUN_ID, 32) ? readStableNumericPolicy(root) : null
  if (policy) {
    assert(!process.env.BUNDLE_NUMERIC_ID_REPLAY_DRY && !process.env.BUNDLE_PACKING_REPLAY_DRY)
    return { mode: 'stable', policy }
  }
  if (process.env.BUNDLE_NUMERIC_ID_REPLAY_DRY === '1' && !process.env.BUNDLE_PACKING_REPLAY_DRY) return { mode: 'dry' }
  return { mode: 'legacy' }
}

module.exports = { assertVerifiedThirdOffDirectParent, assertVerifiedSecondOffTransportParent, POLICY, REFERENCE, ASSISTANT_RELEASE_MODE, FIRST_DISABLED_HISTORICAL_REFERENCE, readCommittedAssistantReleaseMode, assertAssistantBuildMode, assertAssistantCompilerActual, ASYNC_DESCRIPTOR_EXPERIMENT, readCommittedAsyncDescriptorExperiment, SCHEMA, MAX_LINEAGE_RELEASES, policyHistory, readCommittedPolicyAt, validateCommittedPolicyAt, validateCommittedReleasePolicy, validateCommittedReleasePreflight, fingerprintReleaseTree, readStableNumericPolicy, resolveNumericReplayMode }
