/** @jest-environment node */
export {}
const fs=require('node:fs')
const path=require('node:path')
const recovery=require('../../scripts/lib/reviewedNumericUnpublished7808')
const continuity=require('../../scripts/lib/reviewedNumericDependencyContinuity5519')
const raw=fs.readFileSync(path.join(process.cwd(),recovery.FILE))
const registry=Buffer.from("{\"client_bridge\":\"../web-ssr/current/client\",\"client_marker_sha256\":\"723b6ee05c710575f53b1157ac73890f5ce0c19410e11dd457ee7ee5d93d9fd6\",\"current_sha\":\"3faa9f2130a7b879f5cd11da7af060022b2bf686\",\"observed_at\":\"2026-12-29T03:02:34Z\",\"publication_helper_sha256\":\"56e70c7e224e885591943b22088ddb2ffefef564830c56a11f10ff71dee3470d\",\"receipts_regular_dir\":true,\"release_records\":[{\"mode\":\"code\",\"previous\":\"0a3fb53e957e43f12a4a510cfe39501342ee103b\",\"previous_client\":\"../web-ssr/current/client\",\"publication\":\"9d892b033bcfaec165b23d178258722e\",\"receipt_exists\":true,\"receipt_lexists\":true,\"receipt_sha256\":\"cae87e91d901e7f383569c67063b46dd6ba5bd4f0659766e00105c61b1623e84\",\"release_exists\":true,\"restore\":\"0a3fb53e957e43f12a4a510cfe39501342ee103b\",\"restore_client\":\"../web-ssr/current/client\",\"schema_version\":2,\"sha\":\"3faa9f2130a7b879f5cd11da7af060022b2bf686\",\"state\":\"finalized\"},{\"receipt_exists\":false,\"receipt_lexists\":false,\"release_exists\":false,\"release_lexists\":false,\"sha\":\"1c1ebc7754b520c69bcbe36dd4d1bc62c910849d\"},{\"receipt_exists\":false,\"receipt_lexists\":false,\"release_exists\":false,\"release_lexists\":false,\"sha\":\"780809414601573e5aa29a0125e835f206f53df8\"}],\"schema\":\"reviewed-authoritative-code-receipt-read-c32-unpublished-v1\",\"server_backend_sha\":\"0109808851c948e25a554d006d79ee739f2fc46d\"}\n")
const anchor=continuity.C27_SHA, skipped=recovery.SKIPPED_SHA, candidate='a'.repeat(40), next='b'.repeat(40)
const oldRecovery=require('../../scripts/lib/reviewedNumericUnpublished1c1e')
const oldSkipped=oldRecovery.SKIPPED, oldAccepted=oldRecovery.ACCEPTED
describe('exact unpublished 7808 assignment',()=>{
  it('pins real registry and exact reviewed correction paths, rejecting modified evidence',()=>{
    const r=recovery.readReviewBytes(raw)
    expect(()=>recovery.verifyRegistryBytes(registry,r)).not.toThrow()
    for(const key of ['receipt_exists','receipt_lexists','release_exists','release_lexists']){
      const changed=JSON.parse(registry.toString());changed.release_records[2][key]=true
      expect(()=>recovery.verifyRegistryBytes(Buffer.from(JSON.stringify(changed)),r)).toThrow()
    }
    for(const change of [{...r,correction_paths:null},{...r,correction_paths:{...r.correction_paths,unexpected:{}}},{...r,registry_sha256:'e'.repeat(64)}])expect(()=>recovery.readReviewBytes(Buffer.from(JSON.stringify(change)))).toThrow()
    const altered=JSON.parse(raw.toString());altered.correction_paths['hooks/useTravelDetailsNavigation.ts'].after.sha256='e'.repeat(64)
    expect(()=>recovery.readReviewBytes(Buffer.from(JSON.stringify(altered)))).toThrow()
  })
  it('recognizes contaminated history but accepts only the exact singleton and predecessor',()=>{
    expect(recovery.isRecoverySegment([next,skipped])).toBe(true)
    expect(()=>recovery.verifySegment([skipped],anchor,candidate)).not.toThrow()
    for(const gap of [[],[next],[next,skipped],[skipped,next],[skipped,skipped]])expect(()=>recovery.verifySegment(gap,anchor,candidate)).toThrow()
    expect(()=>recovery.verifySegment([skipped],next,candidate)).toThrow()
    expect(()=>recovery.verifySegment([skipped],anchor,skipped)).toThrow()
  })
  it('continuity requires an exact verifier for only the singleton, before reading any accepted pair',()=>{
    const descriptor=Buffer.from("{\n  \"schema\": \"reviewed-stable-numeric-lineage-v2\",\n  \"task\": 5353,\n  \"release_sha\": \"3faa9f2130a7b879f5cd11da7af060022b2bf686\",\n  \"previous_reference_sha256\": \"4e7633eaa7643459035b4da5ce33aa6438b39ec0cdc6c36e9faf139a12435163\",\n  \"published_marker_sha256\": \"723b6ee05c710575f53b1157ac73890f5ce0c19410e11dd457ee7ee5d93d9fd6\",\n  \"published_log_name\": \"prod-3faa9f213-20261229T010224Z.log\",\n  \"variants\": {\n    \"assistant-off\": {\n      \"source_sha\": \"3faa9f2130a7b879f5cd11da7af060022b2bf686\",\n      \"build_run_id\": \"b9334247d21f51b4029483a5dc8300fe\",\n      \"manifest_sha256\": \"8000c67c26b864fb4ba11a0e8ec103953211888587e0fff790ba6166cf7d5162\",\n      \"report_sha256\": \"000da56e60ed99bf79ff2d246181035c9c41cd5ebadcd5642704b732442a81ea\",\n      \"archive\": \"3faa9f2130a7b879f5cd11da7af060022b2bf686-20261229T010811425Z-93828\",\n      \"graph_sha256\": \"bd0b02bb6cf440f76b001bd69e5dc9d0af51a1c4e38598c0d6d990ab6a221c2b\",\n      \"graph_bytes\": 3730805,\n      \"numeric_id_sha256\": \"1abdd39e723b775c88beedda52ea3bc35e16ef2557974fbec84161d8987d82ed\",\n      \"numeric_id_bytes\": 785605,\n      \"prepublication_sha256\": \"b64cca9d60c41f5eec9e72e2e83ea427b6be8a928326a7681165de4ab0673f2c\",\n      \"budget_sha256\": \"ce5e3428afee4166727dba09e29d1ea47342834923a4d57a3c7eccd91c152ab6\",\n      \"emission_sha256\": \"3b3abe14794ab67f8b91c1dbc3040ce38e597467924ff4d2e69a276ef4b114d0\"\n    },\n    \"assistant-on\": {\n      \"source_sha\": \"3faa9f2130a7b879f5cd11da7af060022b2bf686\",\n      \"build_run_id\": \"555955daa39e2b92aa8cd8ebbf25292f\",\n      \"manifest_sha256\": \"78691c2f3de68691f1c7622eb255d4e95588193bc31cb0f1a8cb04c4cc73ed70\",\n      \"report_sha256\": \"62b0dbd940a06de4134bf07bc2c80803f22666bf0f385d04e108af8047558674\",\n      \"archive\": \"3faa9f2130a7b879f5cd11da7af060022b2bf686-20261229T003356940Z-91416\",\n      \"graph_sha256\": \"c9bd90ba9cc77d7c4d38e4e51e8c2daa432724e2be9d847441f3b6c6e5dc2446\",\n      \"graph_bytes\": 3762412,\n      \"numeric_id_sha256\": \"6d8158ba66c6a35053f04d3cbd3a0ce45374045c6452cd727776d4f765098f88\",\n      \"numeric_id_bytes\": 792624,\n      \"prepublication_sha256\": \"f65cece95b23c6f3de18bbdbe6c8f7d4218205f7f47b43944bfa317fb441ba73\",\n      \"budget_sha256\": \"87eede7d34b62682cdd3a6d4c0517e99945030ce0e7d39c3cc3399138dad572d\",\n      \"emission_sha256\": \"de07b5c7edfe32ea75a586c134494656dbae00b58908a753abc8d55fbbe475e8\"\n    }\n  }\n}\n")
    const currentBinding={bound:true,referenceBytes:descriptor}
    const read=(rev:string)=>{if(rev===candidate)return currentBinding;throw new Error('stop before accepted pair')}
    const record=jest.fn(()=>{throw new Error('exact verifier reached')})
    const history=[candidate,skipped,anchor,oldSkipped,oldAccepted]
    expect(()=>continuity.collectLinks(history,candidate,read)).toThrow()
    expect(()=>continuity.collectLinks(history,candidate,read,record)).toThrow('exact verifier reached')
    expect(record).toHaveBeenCalledWith({history:[skipped],currentBinding,previousSha:anchor,currentSha:candidate})
    record.mockClear()
    for(const bad of [[candidate,skipped,next,anchor,oldSkipped,oldAccepted],[candidate,next,skipped,anchor,oldSkipped,oldAccepted]])expect(()=>continuity.collectLinks(bad,candidate,read,record)).toThrow()
    expect(record).not.toHaveBeenCalled()
  })
})
