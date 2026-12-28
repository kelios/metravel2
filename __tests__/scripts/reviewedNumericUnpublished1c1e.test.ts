/** @jest-environment node */
export {}

const recovery = require('../../scripts/lib/reviewedNumericUnpublished1c1e')
// This synthetic negative fixture is deliberately not a committed review record.
describe('#5519 exact unpublished assignment recovery segment',()=>{
  it('recognizes only its exact skipped assignment and refuses unsealed review bytes',()=>{
    expect(recovery.isRecoverySegment([recovery.SKIPPED])).toBe(true)
    expect(recovery.isRecoverySegment(['f'.repeat(40),recovery.SKIPPED])).toBe(true)
    expect(recovery.isRecoverySegment(['f'.repeat(40)])).toBe(false)
    expect(()=>recovery.readReviewBytes(Buffer.from('{}'))).toThrow()
    expect(()=>recovery.verifyRegistryBytes(Buffer.from('{}'),{registry_read_sha256:'0'.repeat(64)})).toThrow()
  })
})
