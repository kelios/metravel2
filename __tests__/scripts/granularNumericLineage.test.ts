/** @jest-environment node */
const { SCHEMA, FIRST_ACCEPTED_SHA, FIRST_UNBOUND_SHA, FIRST_PREPUBLICATION_SHA, immutablePrefix, descriptorShape, verifyFirstAccepted, verifySkippedUnbound, verifyNumericLineage } = require('../../scripts/lib/granularNumericLineage')
const policy = require('../../scripts/lib/granularNumericReleasePolicy')

const h = (char: string) => char.repeat(64)
const sha = (char: string) => char.repeat(40)
const run = (char: string) => char.repeat(32)
const row = (source: string, variant: string, suffix: number) => ({
  source_sha: source, build_run_id: run(variant), manifest_sha256: h('a'), report_sha256: h('b'),
  graph_sha256: h('c'), graph_bytes: 10, archive: `${source}-20261222T123456789Z-${suffix}`,
  numeric_id_sha256: h('d'), numeric_id_bytes: 20, prepublication_sha256: h('e'),
  budget_sha256: h('f'), emission_sha256: h('1'),
})
const descriptor = (source = sha('b')) => ({
  schema: SCHEMA, task:5353, release_sha: source, previous_reference_sha256:h('2'), published_marker_sha256:h('3'),
  published_log_name:`prod-${source.slice(0,9)}-20261222T123456Z.log`,
  variants:{ 'assistant-off':row(source,'a',1), 'assistant-on':row(source,'b',2) },
})

describe('stable numeric monotonic release lineage', () => {
  afterEach(() => jest.restoreAllMocks())

  it('retains historic slots including tombstones, only sorted new identities append', () => {
    const known = [{ identity:h('b'),id:0 },{ identity:h('a'),id:1 }]
    expect(() => immutablePrefix(known,[...known,{ identity:h('c'),id:2 }])).not.toThrow()
    expect(() => immutablePrefix(known,known)).not.toThrow()
    expect(() => immutablePrefix(known,[known[0],{ identity:h('c'),id:1 }])).toThrow()
    expect(() => immutablePrefix(known,[known[0]])).toThrow()
    expect(() => immutablePrefix(known,[...known,{ identity:h('e'),id:2 },{ identity:h('d'),id:3 }])).toThrow()
  })

  it('requires a distinct exact paired lineage proof and immutable reviewed prior release', () => {
    const valid = descriptor()
    expect(() => descriptorShape(valid,true)).not.toThrow()
    expect(() => descriptorShape({ ...valid, variants:{ 'assistant-off':valid.variants['assistant-off'] } },true)).toThrow()
    expect(() => descriptorShape({ ...valid, release_sha:sha('c') },true)).toThrow()
    expect(() => descriptorShape({ ...valid, published_marker_sha256:'' },true)).toThrow()
    expect(() => descriptorShape({ ...valid, variants:{ ...valid.variants,
      'assistant-on':{ ...valid.variants['assistant-on'], build_run_id:valid.variants['assistant-off'].build_run_id } } },true)).toThrow()
  })

  it('refuses a descriptor skipping a bound candidate, even with no archived marker', () => {
    const childProcess = require('node:child_process')
    jest.spyOn(childProcess,'execFileSync').mockReturnValue(Buffer.alloc(0))
    const ref = Buffer.from('same accepted parent')
    const read = jest.spyOn(policy,'readCommittedPolicyAt').mockReturnValue({bound:true,referenceBytes:ref})
    expect(() => verifySkippedUnbound('/fixture',[sha('b')],ref,sha('a'),sha('c'))).toThrow()
    read.mockReturnValue({bound:false,referenceBytes:ref})
    expect(() => verifySkippedUnbound('/fixture',[sha('b')],ref,sha('a'),sha('c'))).not.toThrow()
    read.mockReturnValue({bound:false,referenceBytes:Buffer.from('other seed')})
    expect(() => verifySkippedUnbound('/fixture',[sha('b')],ref,sha('a'),sha('c'))).toThrow()
  })

  it('accepts exact reviewed 5d355 → 1b5 unbound → bad917 seed history only', () => {
    const childProcess = require('node:child_process')
    jest.spyOn(childProcess,'execFileSync').mockReturnValue(Buffer.alloc(0))
    const referenceBytes = Buffer.from("{\n  \"schema\": \"reviewed-dry-granular-numeric-reference-v1\",\n  \"task\": 5353,\n  \"variants\": {\n    \"assistant-off\": {\n      \"source_sha\": \"76f226c676d8f8102e28ccdd6c336ab51c49d043\",\n      \"build_run_id\": \"de4d7958a03d4921190519351015f44d\",\n      \"manifest_sha256\": \"c82a9af8ef54540f3f98b5909479972a1aefdd6f5601f37503ed24f3fb81b95a\",\n      \"report_sha256\": \"4b32c6235ba14ad8deb1024ce42e2ef7fce75fb60ef3fdf460833ac70ad82276\",\n      \"graph_sha256\": \"7fa59c6ed1389678b4824d95ac94bf0b4c433dcd680578f5119cf1a74c2b5c0b\",\n      \"graph_bytes\": 3386394,\n      \"numeric_id_sha256\": \"2204215d077e09b62c0f5f2204683d85590cd021892039de2cbb5ec06e62198d\",\n      \"numeric_id_bytes\": 362871,\n      \"archive\": \"76f226c676d8f8102e28ccdd6c336ab51c49d043-20261222T235831841Z-70258\"\n    },\n    \"assistant-on\": {\n      \"source_sha\": \"76f226c676d8f8102e28ccdd6c336ab51c49d043\",\n      \"build_run_id\": \"d8a23aaebf0149a1a9dc2b817b0d4fe1\",\n      \"manifest_sha256\": \"35a5d8127c588f269372bd76a43a21d6906600c699b304d2c5cf7824d843c7e2\",\n      \"report_sha256\": \"0812d2d4f2485db848b2dcb39cd425c25d0645f2c4a238454d8a572cece454fd\",\n      \"graph_sha256\": \"94e6daf6392c77a62784f5374d38b0e52a93303124e245de2a0e6e43fabdfc71\",\n      \"graph_bytes\": 3408026,\n      \"numeric_id_sha256\": \"519230b02854e9068caefe5bd4172bb8df353fed6ef7131d45f7f1e581f80d75\",\n      \"numeric_id_bytes\": 366290,\n      \"archive\": \"76f226c676d8f8102e28ccdd6c336ab51c49d043-20261223T000006997Z-88060\"\n    }\n  }\n}\n")
    const first = {policyBytes:Buffer.from("{\n  \"schema\": \"reviewed-stable-numeric-release-v1\",\n  \"task\": 5353,\n  \"mode\": \"stable\",\n  \"release_tree_sha256\": \"620f0fadf3370a6bd5ac01ed720a530e262b469d5b6d44529f0a9182bca5c1e1\",\n  \"reference_sha256\": \"9d6f0f71df60ef1c4a2c69139987f4cbbee94a0c75b11f3130f735941afedc81\"\n}\n"),referenceBytes,bound:true}
    const preparatory = {policyBytes:Buffer.from("{\n  \"schema\": \"reviewed-stable-numeric-release-v1\",\n  \"task\": 5353,\n  \"mode\": \"stable\",\n  \"release_tree_sha256\": \"9b84bd6b65e23cf98d462eff1ce51229f29b27eb8dde6dc9ec206e6e4709d8d2\",\n  \"reference_sha256\": \"9d6f0f71df60ef1c4a2c69139987f4cbbee94a0c75b11f3130f735941afedc81\"\n}\n"),referenceBytes,bound:true}
    jest.spyOn(policy,'validateCommittedPolicyAt').mockReturnValue(preparatory)
    const unbound = jest.spyOn(policy,'readCommittedPolicyAt').mockReturnValue({...preparatory,bound:false})
    const history = [FIRST_ACCEPTED_SHA,FIRST_UNBOUND_SHA,FIRST_PREPUBLICATION_SHA]
    const parsedSeed = JSON.parse(referenceBytes.toString())
    expect(() => verifyFirstAccepted('/fixture',history,parsedSeed,first)).not.toThrow()
    expect(() => verifyFirstAccepted('/fixture',[FIRST_ACCEPTED_SHA,FIRST_PREPUBLICATION_SHA],parsedSeed,first)).toThrow()
    unbound.mockReturnValue(preparatory)
    expect(() => verifyFirstAccepted('/fixture',history,parsedSeed,first)).toThrow()
  })

  it('does not equate exact first accepted rebind with its earlier policy commits', () => {
    const current = { source_sha:sha('c') }
    const candidate = descriptor(FIRST_ACCEPTED_SHA)
    const priorHistory = [FIRST_ACCEPTED_SHA,FIRST_UNBOUND_SHA,FIRST_PREPUBLICATION_SHA]
    const history = jest.spyOn(policy,'policyHistory').mockReturnValue([sha('c'),...priorHistory])
    const historical = jest.spyOn(policy,'validateCommittedPolicyAt')
    historical.mockReturnValueOnce({referenceBytes:Buffer.from(JSON.stringify(candidate)),bound:true})
    jest.spyOn(policy,'readCommittedAsyncDescriptorExperiment').mockReturnValue(false)
    jest.spyOn(policy,'readCommittedClosureExperiment').mockReturnValue(false)
    // Without actual ancestor/published-marker/pair proof, even this exact
    // history is not sufficient. No fixture treats publication as Git history.
    expect(() => verifyNumericLineage({ root:'/fixture',canonicalRoot:'/fixture',current,
      receipt:candidate,roots:{} })).toThrow()
    expect(historical).toHaveBeenCalledWith('/fixture',sha('c'))
    historical.mockClear()
    history.mockReturnValue([sha('c')])
    expect(() => verifyNumericLineage({ root:'/fixture',canonicalRoot:'/fixture',current,
      receipt:candidate,roots:{} })).toThrow()
    expect(historical).not.toHaveBeenCalled()
  })
})
