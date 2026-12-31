/** @jest-environment node */
export {}
import path from 'node:path'
import fs from 'node:fs'
import { makeTempDir, removeDir, runIsolatedGit, writeTextFile } from './cli-test-utils'

const transition = require('../../scripts/lib/reviewedNumericDependencyTransition5519')
// Known actual evidence digests in a shape-only fixture; no install or receipt files created.
const fake = (letter: string) => letter.repeat(64)
const shape = () => ({
  schema:'reviewed-numeric-dependency-transition-5519-v2',task:5519,
  base_sha:'0a3fb53e957e43f12a4a510cfe39501342ee103b',
  reference_sha256:'4e7633eaa7643459035b4da5ce33aa6438b39ec0cdc6c36e9faf139a12435163',
  inputs:{
    'package.json':{old:'60fcaae550f676db45b9a25aacdc3b3edeb28b819b5be52c010f0f49d9adeac8',new:'9ef270b44004e815225ea141b49b5a2b59cd42b8b38b1c8866eb4b00839c509a'},
    'yarn.lock':{old:'b082470387a7081f66ebab1fd385a6952f5dfb1c4078f0acece17dbc3ecdae61',new:'5cdc9e2459ee4f064a5b187dbc0241fbe1269e50fb5770656f3c03f58775e03d'},
  },
  old_integrity_sha256:'49fd2571ef22f51d9c6d2468367c54f588b255a74033d659727ba7f968ca9c4c',new_integrity_sha256:'b25a6de48429c79af90cec1bd6b5f5c088b4ad4b09807ca8034fa2d2dae0a572',
  old_context_toolchain:'6bea7e1b234e4679887f7b6dcc18a900d7c810d6bd5ded5e1800f99c9d330653',new_context_toolchain:'6c03aa12edbe037768d46af9bd1b021c2b6c356c3499738b0853577348234ae8',
  old_report_toolchain:'ce0d36ea061054ca5d797e0e10ae233fa326b84073c9e2f17b0d4ab1c8719712',new_report_toolchain:'f96326beb0025bbc3e504bdcd8188b98b896e9241e42e224fd1f59e055baa8cb',
  versions:{node:'22.24.0',expo:'58.0.21',metro:'0.87.1',zlib:'1.4-02826db',brotli:'1.1.0'},
  old_growth_sha256:'8a8b846c149d25134927c07f770f34655afc905458a74740e60a85404e291ae8',new_growth_sha256:fake('c'),
  evidence:{"install_log":"ff7aa00c2b59dea85785e7ef1dbadbc4a459f5df0baef4b82279655c29c91b64","audit_log":"f12f4949b24ac42138b29a197fb7eee6eeee5ef35ae6b16a500069fba1756d54","install_exit":"9a271f2a916b0b6ee6cecb2426f0b3206ef074578be55d9bc94f6f3fe3ab86aa","audit_exit":"9a271f2a916b0b6ee6cecb2426f0b3206ef074578be55d9bc94f6f3fe3ab86aa","manifest_lock":"3ad2940c969687a6367d117f69057152177e4bc98a9ed52eb7e754c93e9250ba"},
})
describe('#5519 exact node-forge transition',()=>{
  it('routes a committed active successor through its own protected continuation, never the old fallback',()=>{
    const root=fs.realpathSync(makeTempDir('metravel-5519-successor-route-'))
    const continuity=require('../../scripts/lib/reviewedNumericDependencyContinuity5519')
    const successor=require('../../scripts/lib/reviewedNumericUnpublishedV29Successor')
    const current=jest.spyOn(continuity,'verifyV29SuccessorContinuation').mockImplementation(()=>{throw new Error('fixture successor authorization refused')})
    const fallback=jest.spyOn(continuity,'verifyAcceptedContinuation').mockImplementation(()=>{throw new Error('fixture historical fallback refused')})
    try {
      expect(runIsolatedGit(['init','--quiet'],root).status).toBe(0)
      const commit=(record:object)=>{
        writeTextFile(path.join(root,transition.FILE),JSON.stringify(record)+'\n')
        expect(runIsolatedGit(['add',transition.FILE],root).status).toBe(0)
        expect(runIsolatedGit(['-c','user.name=Fixture','-c','user.email=fixture@example.invalid','commit','--quiet','-m','fixture'],root).status).toBe(0)
        return runIsolatedGit(['rev-parse','HEAD'],root).stdout.trim()
      }
      const actualHead=commit({schema:successor.SCHEMA})
      const historicalSha='82e9a2f0dc9b0a23ae5fc86391d3903467ce0bd5'
      expect(()=>transition.verifyRetainedHistoricalInstall(root,root,historicalSha,{})).toThrow('fixture successor authorization refused')
      expect(current).toHaveBeenCalledWith(root,root,actualHead)
      expect(fallback).not.toHaveBeenCalled()
      current.mockClear()
      expect(transition.verifyRetainedHistoricalInstall(root,root,'a'.repeat(40),{})).toBe(false)
      expect(current).not.toHaveBeenCalled()
      const unrelated=commit({schema:'unreviewed-other-schema'})
      expect(()=>transition.verifyRetainedHistoricalInstall(root,root,historicalSha,{})).toThrow('fixture historical fallback refused')
      expect(fallback).toHaveBeenCalledWith(root,root,unrelated)
      expect(current).not.toHaveBeenCalled()
    } finally {current.mockRestore();fallback.mockRestore();removeDir(root)}
  })

  it('refuses arbitrary historical revisions and substituted receipt bytes',()=>{
    const historicalSha='82e9a2f0dc9b0a23ae5fc86391d3903467ce0bd5'
    expect(()=>transition.verifyHistoricalChain('f'.repeat(40),Buffer.from('{}'),{},shape())).toThrow()
    expect(()=>transition.verifyHistoricalChain(historicalSha,Buffer.from('{}'),{},shape())).toThrow()
    expect(()=>transition.verifyHistoricalChain(historicalSha,null,{},shape())).toThrow()
  })
  it('pins known source/input/context and rejects other dependencies or missing evidence',()=>{
    const r=shape()
    expect(()=>transition.verifyShape(r)).not.toThrow()
    expect(()=>transition.verifyShape({...r,task:5400})).toThrow()
    expect(()=>transition.verifyShape({...r,base_sha:'1'.repeat(40)})).toThrow()
    expect(()=>transition.verifyShape({...r,reference_sha256:fake('d')})).toThrow()
    expect(()=>transition.verifyShape({...r,inputs:{...r.inputs,'patches/other.patch':{old:fake('d'),new:null}}})).toThrow()
    expect(()=>transition.verifyShape({...r,inputs:{...r.inputs,'yarn.lock':{...r.inputs['yarn.lock'],new:fake('d')}}})).toThrow()
    expect(()=>transition.verifyShape({...r,versions:{...r.versions,expo:'different'}})).toThrow()
    expect(()=>transition.verifyShape({...r,new_integrity_sha256:r.old_integrity_sha256})).toThrow()
    expect(()=>transition.verifyShape({...r,evidence:{...r.evidence,audit_exit:null}})).toThrow()
  })
  it('requires exactly both reviewed context transitions without changing caps',()=>{
    const r=shape()
    const before={anchors:{off:'same'},maintenance:{files:4},grant_cap:{files:8},grants:[],context_transitions:[] as object[]}
    const row=(field:string,from:string,to:string,files:(keyof typeof r.inputs)[])=>({task:5519,field,from,to,base_sha:r.base_sha,variants:['assistant-off','assistant-on'],inputs:files.map(file=>({path:file,before_sha256:r.inputs[file].old})),owner:'source',reviewed_by:'peer',reviewed_at:'2026-01-01T10:00:00Z',reason:'synthetic check'})
    const next={...before,context_transitions:[row('report_toolchain',r.old_report_toolchain,r.new_report_toolchain,['yarn.lock']),row('context_toolchain',r.old_context_toolchain,r.new_context_toolchain,['package.json','yarn.lock'])]}
    expect(()=>transition.verifyGrowthTransition(before,next,r)).not.toThrow()
    expect(()=>transition.verifyGrowthTransition(before,{...next,maintenance:{files:100}},r)).toThrow()
    expect(()=>transition.verifyGrowthTransition(before,{...next,context_transitions:[next.context_transitions[0]]},r)).toThrow()
    expect(()=>transition.verifyGrowthTransition(before,{...next,context_transitions:[next.context_transitions[0],{...next.context_transitions[1],reviewed_by:'source'}]},r)).toThrow()
  })
})
