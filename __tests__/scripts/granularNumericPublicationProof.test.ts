/** @jest-environment node */
const { buildPublicationProof, inspectPublicationPrefix, verifyAcceptedPublication } = require('../../scripts/lib/granularNumericPublicationProof')
const crypto = require('node:crypto')
const fs = require('node:fs')
const hash = (bytes: Buffer) => crypto.createHash('sha256').update(bytes).digest('hex')
const sha = 'a'.repeat(40), run = 'b'.repeat(32), id = 'c'.repeat(32)
const short = sha.slice(0,9)
const date = '2026-12-22T12:34:56.789Z'
const reportName = `bundle-budget-v1-${sha}-20261222T123456789Z-${'d'.repeat(16)}.json`
const logName = `prod-${short}-20261222T123456Z.log`
const prefixText = [
  `🚀 Прод-выкат ${short} из /fixture (DEPLOY=1)`,
  `📊 Bundle budget report: /fixture/${reportName}`,
  '✅ Stable numeric prepublication evidence verified',
  JSON.stringify({ready:true,sha}),
  `🔖 Публикация ${short}: --publication-id ${id}`,
  JSON.stringify({publication:id,receipt:`web-ssr/receipts/${sha}.json`,sha}),
  JSON.stringify({finalized:true,sha}),
  `✅ Прод отдаёт /.build-source.json с sha ${short}`,
  '✅ Смоук прода: /health, /, /api/travels/ — 200',
  '',
].join('\n')
const context = {source_sha:sha,run_id:run,flags:{EXPO_PUBLIC_AI_ASSISTANT:'<unset>'}}
describe('stable numeric accepted publication evidence', () => {
  afterEach(() => jest.restoreAllMocks())
  it('requires an actual deploy prefix with exact publication and finalization, not a same-source dry run', () => {
    expect(inspectPublicationPrefix(Buffer.from(prefixText),sha,reportName)).toBe(id)
    for (const bad of [prefixText.replace('DEPLOY=1','DEPLOY=0'),
      prefixText.replace('"finalized":true','"finalized":false'),
      prefixText.replace(`"publication":"${id}"`,'"publication":"other"'),
      prefixText.replace('✅ Stable numeric prepublication evidence verified\n',''),
      prefixText.replace('✅ Stable numeric prepublication evidence verified\n','✅ Stable numeric prepublication evidence verified\n✅ Stable numeric prepublication evidence verified\n'),
      prefixText.replace('— 200','— 503')]) {
      expect(() => inspectPublicationPrefix(Buffer.from(bad),sha,reportName)).toThrow()
    }
  })
  it('binds original archived log prefix, final exit and exact observed client marker to the actual report/ledger/run', () => {
    const logPrefix = Buffer.from(prefixText)
    const marker = Buffer.from(JSON.stringify({sha,dirty:false}))
    const h = 'e'.repeat(64)
    const proof = buildPublicationProof({logPrefix,logName,context,reportName,reportSha256:h,
      prepublicationSha256:h,ledgerSha256:h,graphSha256:h,budgetSha256:h,markerSha256:hash(marker)})
    const manifest = {original_exit_code:0,log_prefix:proof.log_prefix,stable_numeric_publication:proof,
      files:{'.build-source.json':{sha256:hash(marker)}}}
    const report = {generated_at:date}
    const row = {source_sha:sha,build_run_id:run,report_sha256:h,prepublication_sha256:h,numeric_id_sha256:h,
      graph_sha256:h,budget_sha256:h}
    const descriptor = {release_sha:sha,published_log_name:logName,published_marker_sha256:hash(marker)}
    const args = {canonicalRoot:'/fixture',manifest,context,descriptor,row,report,archivedMarker:marker,
      observedMarker:marker,requiresMachineProof:true}
    let full = Buffer.concat([logPrefix,Buffer.from('⏱  Выкат целиком: 12 с, код выхода 0\n')])
    jest.spyOn(fs,'lstatSync').mockImplementation(() => ({isFile:()=>true,size:full.length}))
    jest.spyOn(fs,'realpathSync').mockImplementation((name: string)=>name)
    jest.spyOn(fs,'readFileSync').mockImplementation(()=>full)
    expect(verifyAcceptedPublication(args)).toEqual(proof)
    expect(() => verifyAcceptedPublication({...args,observedMarker:Buffer.from(JSON.stringify({sha,dirty:false,other:true}))})).toThrow()
    expect(() => verifyAcceptedPublication({...args,row:{...row,build_run_id:'f'.repeat(32)}})).toThrow()
    expect(() => verifyAcceptedPublication({...args,manifest:{...manifest,stable_numeric_publication:undefined}})).toThrow()
    full = Buffer.concat([logPrefix,Buffer.from('⏱  Выкат целиком: 12 с, код выхода 1\n')])
    expect(() => verifyAcceptedPublication(args)).toThrow()
    full = Buffer.from(prefixText.replace('DEPLOY=1','DEPLOY=0') + '⏱  Выкат целиком: 12 с, код выхода 0\n')
    expect(() => verifyAcceptedPublication(args)).toThrow()
  })
})
