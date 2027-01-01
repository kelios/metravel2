/** @jest-environment node */
export {}
const {createHash}=require('node:crypto')
const continuity=require('../../scripts/lib/reviewedNumericDependencyContinuity5519')
const sha=(b:Buffer)=>createHash('sha256').update(b).digest('hex')
// Actual immutable descriptor bytes; these fixtures exercise only traversal,
// never claim a synthetic marker/archive or publication is valid.
const acceptedReference=Buffer.from("{\n  \"schema\": \"reviewed-stable-numeric-lineage-v2\",\n  \"task\": 5353,\n  \"release_sha\": \"3faa9f2130a7b879f5cd11da7af060022b2bf686\",\n  \"previous_reference_sha256\": \"4e7633eaa7643459035b4da5ce33aa6438b39ec0cdc6c36e9faf139a12435163\",\n  \"published_marker_sha256\": \"723b6ee05c710575f53b1157ac73890f5ce0c19410e11dd457ee7ee5d93d9fd6\",\n  \"published_log_name\": \"prod-3faa9f213-20261229T010224Z.log\",\n  \"variants\": {\n    \"assistant-off\": {\n      \"source_sha\": \"3faa9f2130a7b879f5cd11da7af060022b2bf686\",\n      \"build_run_id\": \"b9334247d21f51b4029483a5dc8300fe\",\n      \"manifest_sha256\": \"8000c67c26b864fb4ba11a0e8ec103953211888587e0fff790ba6166cf7d5162\",\n      \"report_sha256\": \"000da56e60ed99bf79ff2d246181035c9c41cd5ebadcd5642704b732442a81ea\",\n      \"archive\": \"3faa9f2130a7b879f5cd11da7af060022b2bf686-20261229T010811425Z-93828\",\n      \"graph_sha256\": \"bd0b02bb6cf440f76b001bd69e5dc9d0af51a1c4e38598c0d6d990ab6a221c2b\",\n      \"graph_bytes\": 3730805,\n      \"numeric_id_sha256\": \"1abdd39e723b775c88beedda52ea3bc35e16ef2557974fbec84161d8987d82ed\",\n      \"numeric_id_bytes\": 785605,\n      \"prepublication_sha256\": \"b64cca9d60c41f5eec9e72e2e83ea427b6be8a928326a7681165de4ab0673f2c\",\n      \"budget_sha256\": \"ce5e3428afee4166727dba09e29d1ea47342834923a4d57a3c7eccd91c152ab6\",\n      \"emission_sha256\": \"3b3abe14794ab67f8b91c1dbc3040ce38e597467924ff4d2e69a276ef4b114d0\"\n    },\n    \"assistant-on\": {\n      \"source_sha\": \"3faa9f2130a7b879f5cd11da7af060022b2bf686\",\n      \"build_run_id\": \"555955daa39e2b92aa8cd8ebbf25292f\",\n      \"manifest_sha256\": \"78691c2f3de68691f1c7622eb255d4e95588193bc31cb0f1a8cb04c4cc73ed70\",\n      \"report_sha256\": \"62b0dbd940a06de4134bf07bc2c80803f22666bf0f385d04e108af8047558674\",\n      \"archive\": \"3faa9f2130a7b879f5cd11da7af060022b2bf686-20261229T003356940Z-91416\",\n      \"graph_sha256\": \"c9bd90ba9cc77d7c4d38e4e51e8c2daa432724e2be9d847441f3b6c6e5dc2446\",\n      \"graph_bytes\": 3762412,\n      \"numeric_id_sha256\": \"6d8158ba66c6a35053f04d3cbd3a0ce45374045c6452cd727776d4f765098f88\",\n      \"numeric_id_bytes\": 792624,\n      \"prepublication_sha256\": \"f65cece95b23c6f3de18bbdbe6c8f7d4218205f7f47b43944bfa317fb441ba73\",\n      \"budget_sha256\": \"87eede7d34b62682cdd3a6d4c0517e99945030ce0e7d39c3cc3399138dad572d\",\n      \"emission_sha256\": \"de07b5c7edfe32ea75a586c134494656dbae00b58908a753abc8d55fbbe475e8\"\n    }\n  }\n}\n")
const oldReference=Buffer.from("{\n  \"schema\": \"reviewed-stable-numeric-lineage-v2\",\n  \"task\": 5353,\n  \"release_sha\": \"0a3fb53e957e43f12a4a510cfe39501342ee103b\",\n  \"previous_reference_sha256\": \"76cf6034c8ca0bfb45a0854cce051886fa33e2f3c5508b7a935f902ec43ae00b\",\n  \"published_marker_sha256\": \"cd0b8b828562966afd316ad9903f2b357400623d7c7fe348d50b1c08e47acf7d\",\n  \"published_log_name\": \"prod-0a3fb53e9-20261228T213045Z.log\",\n  \"variants\": {\n    \"assistant-off\": {\n      \"source_sha\": \"0a3fb53e957e43f12a4a510cfe39501342ee103b\",\n      \"build_run_id\": \"5c29132c6d04680459c289151b666683\",\n      \"manifest_sha256\": \"5a336b172def64ba1a63492d9c17fc3cbbb66c0ff5faa3b437334e6df859895e\",\n      \"report_sha256\": \"20914bd3a42e7daedc531df262d6c133413849e62c7e776eeaaa1324583b6d06\",\n      \"archive\": \"0a3fb53e957e43f12a4a510cfe39501342ee103b-20261228T213816918Z-61374\",\n      \"graph_sha256\": \"5787f850860887d765baec0fc299021a1224210db8d14baa4bbea98d7df949c9\",\n      \"graph_bytes\": 3730489,\n      \"numeric_id_sha256\": \"5c258b1c4c6310e22f93ab1c2fc859d7cb0ff7693efb38947a3c696d98bc7aca\",\n      \"numeric_id_bytes\": 785425,\n      \"prepublication_sha256\": \"d72640b8810f6358c6cb319bb4826b497a91c7687934e9c64c3540e13af973d5\",\n      \"budget_sha256\": \"1dfe0fbeb0e43dc74e99eedb3aefbb584809dbcaa3fb4a74c3631d8e277428ac\",\n      \"emission_sha256\": \"7d61431f317761b39f0a30744b087e3519ad1c1cbeaca39cc0a0582acdd21757\"\n    },\n    \"assistant-on\": {\n      \"source_sha\": \"0a3fb53e957e43f12a4a510cfe39501342ee103b\",\n      \"build_run_id\": \"b274548ec1f618200c7ac0c232cffc1e\",\n      \"manifest_sha256\": \"96f93ebdb55337fbc5f735654a5b3f7987796eb014f22e482d2421e6476df6a7\",\n      \"report_sha256\": \"e174212e994a1d05b0903946d776648565985eaebc10041b2d143126e55350db\",\n      \"archive\": \"0a3fb53e957e43f12a4a510cfe39501342ee103b-20261228T211633892Z-52375\",\n      \"graph_sha256\": \"c1f589f591183f19cde993933c5fc44ee30d5f8b1f7d5c6b13a3e2133136f4a9\",\n      \"graph_bytes\": 3762096,\n      \"numeric_id_sha256\": \"07d388737b3598001baf3beedc11f7a645ee31ce6d138d7468066940cab55952\",\n      \"numeric_id_bytes\": 792444,\n      \"prepublication_sha256\": \"da1a7f4b9faa19b36ec927afcdf402c2cd91be08b240dedebbb43a735cf18b09\",\n      \"budget_sha256\": \"8f8f9e7eea6b8f47e97f94a9ad1fdd4155daaf278ba9d88ec00489eafeefa805\",\n      \"emission_sha256\": \"63072232f140fc3e55b300ddd2d055196d00c67aaea431566a0032e229ba12af\"\n    }\n  }\n}\n")
const anchorPolicy=Buffer.from("{\n  \"schema\": \"reviewed-stable-numeric-release-v1\",\n  \"task\": 5353,\n  \"mode\": \"stable\",\n  \"release_tree_sha256\": \"7e976e1f7faf2c41559f39facf3cc24533eb25b7ea04ad0019bd3a4923a52d93\",\n  \"reference_sha256\": \"4e7633eaa7643459035b4da5ce33aa6438b39ec0cdc6c36e9faf139a12435163\"\n}\n")

const actualContinuity=Buffer.from("{\n  \"schema\": \"reviewed-accepted-numeric-dependency-continuity-5519-v1\",\n  \"task\": 5519,\n  \"accepted_sha\": \"3faa9f2130a7b879f5cd11da7af060022b2bf686\",\n  \"accepted_policy_sha256\": \"5052ddc9bb14a9a7601fa532485fc35d241b6ae60bb33dd73c64c23d9b713889\",\n  \"accepted_tree_sha256\": \"7e976e1f7faf2c41559f39facf3cc24533eb25b7ea04ad0019bd3a4923a52d93\",\n  \"accepted_original_reference_sha256\": \"4e7633eaa7643459035b4da5ce33aa6438b39ec0cdc6c36e9faf139a12435163\",\n  \"accepted_descriptor_sha256\": \"35264e218f37641cef56d82ae6b86af2f455380ef973658d2d9a3f4bdd7bf71a\",\n  \"published_marker_sha256\": \"723b6ee05c710575f53b1157ac73890f5ce0c19410e11dd457ee7ee5d93d9fd6\",\n  \"published_receipt_sha256\": \"cae87e91d901e7f383569c67063b46dd6ba5bd4f0659766e00105c61b1623e84\",\n  \"registry_sha256\": \"7e046ade72a348807c609f5f4b2efa372a3b1c4e9bac7ed4c7e04af33210d4f1\",\n  \"registry_observed_at\": \"2026-12-29T01:22:49Z\",\n  \"dependency_transition_sha256\": \"922f2dbc7ef1e25f37b53ce6af036fd4f98ba6fc8ca662b6fea9d0d4c40877d3\"\n}\n")
const actualRegistry=Buffer.from("{\"client_bridge\":\"../web-ssr/current/client\",\"client_marker_sha256\":\"723b6ee05c710575f53b1157ac73890f5ce0c19410e11dd457ee7ee5d93d9fd6\",\"current_sha\":\"3faa9f2130a7b879f5cd11da7af060022b2bf686\",\"observed_at\":\"2026-12-29T01:22:49Z\",\"publication_helper_sha256\":\"56e70c7e224e885591943b22088ddb2ffefef564830c56a11f10ff71dee3470d\",\"receipts_regular_dir\":true,\"release_records\":[{\"mode\":\"code\",\"previous\":\"0a3fb53e957e43f12a4a510cfe39501342ee103b\",\"previous_client\":\"../web-ssr/current/client\",\"publication\":\"9d892b033bcfaec165b23d178258722e\",\"receipt_exists\":true,\"receipt_lexists\":true,\"receipt_sha256\":\"cae87e91d901e7f383569c67063b46dd6ba5bd4f0659766e00105c61b1623e84\",\"release_exists\":true,\"restore\":\"0a3fb53e957e43f12a4a510cfe39501342ee103b\",\"restore_client\":\"../web-ssr/current/client\",\"schema_version\":2,\"sha\":\"3faa9f2130a7b879f5cd11da7af060022b2bf686\",\"state\":\"finalized\"},{\"receipt_exists\":false,\"receipt_lexists\":false,\"release_exists\":false,\"release_lexists\":false,\"sha\":\"1c1ebc7754b520c69bcbe36dd4d1bc62c910849d\"}],\"schema\":\"reviewed-authoritative-code-receipt-read-c27-v1\",\"server_backend_sha\":\"0109808851c948e25a554d006d79ee739f2fc46d\"}\n")
const anchor=continuity.C27_SHA
const skippedSha='1c1ebc7754b520c69bcbe36dd4d1bc62c910849d'
const priorSha='0a3fb53e957e43f12a4a510cfe39501342ee103b'
const candidate='a'.repeat(40),nextCandidate='b'.repeat(40)
const bound=(referenceBytes:Buffer)=>({bound:true,referenceBytes})
const anchorBinding={...bound(oldReference),policyBytes:anchorPolicy,policy:JSON.parse(anchorPolicy.toString())}
const rows=()=>({[candidate]:bound(acceptedReference),[anchor]:anchorBinding})
const fakeNextDescriptor=()=>{
  const d=JSON.parse(acceptedReference.toString());d.release_sha=candidate;d.previous_reference_sha256=sha(acceptedReference);d.published_log_name=`prod-${candidate.slice(0,9)}-20261229T010224Z.log`
  for(const row of Object.values(d.variants) as any[]){row.source_sha=candidate;row.archive=row.archive.replace(anchor,candidate)}
  return Buffer.from(JSON.stringify(d))
}
const reader=(bindings:Record<string,unknown>)=>(rev:string)=>bindings[rev]
describe('#5519 accepted publication continuity prerequisites',()=>{
  it('distinguishes candidate from its accepted predecessor and reaches the exact anchor',()=>{
    const result=continuity.collectLinks([candidate,anchor,skippedSha,priorSha],candidate,reader(rows()))
    expect(result.links.map((x:any)=>[x.candidate,x.previous])).toEqual([[candidate,anchor]])
    expect(result.anchorBinding).toBe(anchorBinding)
    const extended={...rows(),[nextCandidate]:bound(fakeNextDescriptor())}
    expect(continuity.collectLinks([nextCandidate,candidate,anchor,skippedSha,priorSha],nextCandidate,reader(extended)).links.map((x:any)=>x.previous)).toEqual([candidate,anchor])
  })
  it('refuses arbitrary ancestry, skipped bound tips, cycles and incorrect anchor chain',()=>{
    for(const history of [[candidate,skippedSha,priorSha],[candidate,nextCandidate,anchor,skippedSha,priorSha],[candidate,anchor,candidate,skippedSha,priorSha],[candidate,anchor,priorSha,skippedSha],[anchor,skippedSha,priorSha]])
      expect(()=>continuity.collectLinks(history,candidate,reader(rows()))).toThrow()
    expect(()=>continuity.collectLinks([candidate,anchor,skippedSha,priorSha],candidate,reader({...rows(),[anchor]:{...anchorBinding,bound:false}}))).toThrow()
  })
  it('requires exact accepted anchor bytes, policy and reference digest',()=>{
    const history=[candidate,anchor,skippedSha,priorSha]
    for(const replacement of [{...anchorBinding,referenceBytes:Buffer.from('{}')},{...anchorBinding,policyBytes:Buffer.from('{}')},{...anchorBinding,policy:{release_tree_sha256:'e'.repeat(64)}}])
      expect(()=>continuity.collectLinks(history,candidate,reader({...rows(),[anchor]:replacement}))).toThrow()
    const altered=JSON.parse(acceptedReference.toString());altered.published_marker_sha256='e'.repeat(64)
    expect(()=>continuity.collectLinks(history,candidate,reader({...rows(),[candidate]:bound(Buffer.from(JSON.stringify(altered)))}))).toThrow()
    expect(()=>continuity.collectLinks(history,candidate,reader({...rows(),[candidate]:bound(Buffer.from('{}'))}))).toThrow()
  })
  it('binds exact genuine finalized registry and refuses changed receipt, marker, publication or skipped records',()=>{
    const r=continuity.verifyContinuityRecord(actualContinuity)
    expect(()=>continuity.verifyRegistryBytes(actualRegistry,r)).not.toThrow()
    const original=JSON.parse(actualRegistry.toString())
    const variants=[{...original,client_marker_sha256:'e'.repeat(64)},{...original,release_records:[{...original.release_records[0],receipt_sha256:'e'.repeat(64)},original.release_records[1]]},{...original,release_records:[{...original.release_records[0],state:'active'},original.release_records[1]]},{...original,release_records:[original.release_records[0],{...original.release_records[1],receipt_exists:true}]},{...original,release_records:[{...original.release_records[0],publication:'different'},original.release_records[1]]}]
    for(const value of variants)expect(()=>continuity.verifyRegistryBytes(Buffer.from(JSON.stringify(value)),r)).toThrow()
    expect(()=>continuity.verifyRegistryBytes(actualRegistry,{...r,registry_sha256:'e'.repeat(64)})).toThrow()
    expect(()=>continuity.verifyContinuityRecord(Buffer.from(JSON.stringify({...r,published_receipt_sha256:'e'.repeat(64)})))).toThrow()
  })
  it('does not accept absent, fabricated or malformed continuity and registry records',()=>{
    for(const value of [null,Buffer.from('{}'),Buffer.from('not json'),Buffer.alloc(8193)]){
      expect(()=>continuity.verifyContinuityRecord(value)).toThrow()
      expect(()=>continuity.verifyRegistryBytes(value,{})).toThrow()
    }
  })
})

describe('third exact OFF historical continuation dispatch (adapter fixtures only)',()=>{
  const thirdSchema='reviewed-numeric-dependency-transition-off-only-693161-v1'
  it('recognizes exactly three explicit OFF schemas, no generic successor',()=>{
    for(const schema of ['reviewed-numeric-dependency-transition-off-only-4830-v1','reviewed-numeric-dependency-transition-off-only-193e-v1',thirdSchema])
      expect(continuity.isCurrentOffOnlyHistoricalPerformanceSchema(schema)).toBe(true)
    for(const schema of [undefined,null,'reviewed-numeric-dependency-transition-off-only-other-v1','reviewed-numeric-dependency-transition-off-only-693161-v2','reviewed-stable-numeric-lineage-off-only-v3'])
      expect(continuity.isCurrentOffOnlyHistoricalPerformanceSchema(schema)).toBe(false)
  })
  it('requires current verification and the ordered exact three branded historical marker readers',()=>{
    jest.isolateModules(()=>{
      const cp=require('node:child_process')
      const head='a'.repeat(40),root='/fixture/current',canonical='/fixture/canonical'
      const git=jest.spyOn(cp,'execFileSync').mockImplementation((_file:string,args:string[])=>{
        if(args.join(' ')==='rev-parse HEAD')return Buffer.from(head+'\n')
        if(args[0]==='ls-tree'&&args[1]==='-z'&&args[2]===head)return Buffer.from('100644 blob '+'b'.repeat(40)+'\tconfig/reviewed-numeric-dependency-transition.json\0')
        if(args.join(' ')==='show '+head+':config/reviewed-numeric-dependency-transition.json')return Buffer.from(JSON.stringify({schema:thirdSchema}))
        throw new Error('unexpected fixture git read')
      })
      try{
        const adapter=require('../../scripts/lib/reviewedNumericDependencyContinuity5519')
        const policy=require('../../scripts/lib/granularNumericReleasePolicy')
        const current=require('../../scripts/lib/reviewedNumericOffOnlyCurrentTransition693161')
        const third=require('../../scripts/lib/reviewedNumericAcceptedOffAnchor693161')
        const second=require('../../scripts/lib/reviewedNumericAcceptedOffAnchor193e')
        const first=require('../../scripts/lib/reviewedNumericAcceptedOffAnchor4830')
        const firstFact=Object.freeze({sourceSha:first.ANCHOR_SHA,sourceTree:first.ANCHOR_TREE,previousSha:first.BASE_SHA,historyOnly:true})
        const secondFact=Object.freeze({sourceSha:second.ANCHOR_SHA,sourceTree:second.ANCHOR_TREE,previousSha:first.ANCHOR_SHA,historyOnly:true,historicalAnchor:firstFact})
        const thirdFact=Object.freeze({sourceSha:third.ANCHOR_SHA,sourceTree:third.ANCHOR_TREE,previousSha:second.ANCHOR_SHA,historyOnly:true,historicalAnchor:secondFact})
        const facts=Object.freeze({sourceSha:head,canonicalRoot:canonical,baseSha:third.ANCHOR_SHA,baseTree:third.ANCHOR_TREE,acceptedAnchor:thirdFact,historicalAnchor:secondFact})
        // Real brands reject invented facts. The following adapter-only mocks
        // exercise ordered calls and never assert a synthetic proof is valid.
        expect(()=>current.assertVerifiedCurrentOffOnlyDependencyContext(facts)).toThrow()
        for(const [mod,fact] of [[third,thirdFact],[second,secondFact],[first,firstFact]])
          expect(()=>mod.observedMarkerForAcceptedAnchor(fact)).toThrow()
        const binding={bound:true,referenceBytes:Buffer.from('fixture-only')}
        const committed=jest.spyOn(policy,'validateCommittedPolicyAt').mockReturnValue(binding)
        const verify=jest.spyOn(current,'verifyCurrentOffOnlyDependencyContext').mockReturnValue(facts)
        const assertCurrent=jest.spyOn(current,'assertVerifiedCurrentOffOnlyDependencyContext').mockImplementation((value:unknown)=>{if(value!==facts)throw new Error('wrong current fixture');return value})
        const reads:string[]=[]
        const marker=(mod:typeof third,want:object,name:string)=>jest.spyOn(mod,'observedMarkerForAcceptedAnchor').mockImplementation((value:unknown)=>{if(value!==want)throw new Error('wrong historical fixture');reads.push(name);return Buffer.from(name)})
        const thirdRead=marker(third,thirdFact,'third')
        const secondRead=marker(second,secondFact,'second')
        const firstRead=marker(first,firstFact,'first')
        expect(adapter.verifyCurrentOffOnlyHistoricalPerformanceContext(root,canonical,head)).toBe(facts)
        expect(committed).toHaveBeenCalledWith(root,head)
        expect(verify).toHaveBeenCalledWith({root,canonicalRoot:canonical,currentSha:head,currentBinding:binding})
        expect(assertCurrent).toHaveBeenCalledWith(facts)
        expect(reads).toEqual(['third','second','first'])
        // A current brand is still required even if every historical object
        // would otherwise be exact.
        verify.mockReturnValueOnce({...facts})
        expect(()=>adapter.verifyCurrentOffOnlyHistoricalPerformanceContext(root,canonical,head)).toThrow('wrong current fixture')
        expect(reads).toEqual(['third','second','first'])
        // Failure of the innermost historical reader remains fatal.
        firstRead.mockImplementationOnce(()=>{throw new Error('retired historical fixture')})
        expect(()=>adapter.verifyCurrentOffOnlyHistoricalPerformanceContext(root,canonical,head)).toThrow('retired historical fixture')
        thirdRead.mockRestore();secondRead.mockRestore();firstRead.mockRestore()
        assertCurrent.mockRestore();verify.mockRestore();committed.mockRestore()
      }finally{git.mockRestore()}
    })
  })
})
