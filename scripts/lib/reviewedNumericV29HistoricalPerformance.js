'use strict'
// Exact already approved historical original artifacts, not a new budget
// measurement, reset, override, archive migration or caller-selected root.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto')
const P='/Users/juliasavran/PhpstormProjects/metravel2',Q='/Users/juliasavran/PhpstormProjects/.s49-fe-c68-ua-frozen.hVOqGg5P/worktree',C='/Users/juliasavran/PhpstormProjects/.s49-fe-v29-prior-proof-20261231/canonical',W=path.join(path.dirname(C),'release-owner'),DEPLOY=path.join(path.dirname(C),'worktrees','deploy-prod'),SCOPE='045bbcdeb0c45d2ecb31a1492ed49a9b22fa590554ecbcc6f28fa90e2e528a38',TRANSFER='85e74cb0ca1ada9b898d76fefcff883705d1cc5afd36aded0e118ea9300438f5'
const exactReceipts=Object.freeze({'52b08a57ab764c177b81976a0af3ad07c7ef5cb5b964697add7b95040023baf2':{sourceSha:'19ce0cb9e7075f89c1313bb70cec3856d89fbccf',continuationSha:'b65ae846c982b3138c9616951dbb6a8d8c7e1ddc',probeSha:'6d665d4e3f52a8d2d71c1a1ba6167da59ff1e202'},'a696163b2bfc27937e38077210a85eaa27e566ed5ccc4ae943e60cf510de47c1':{sourceSha:'82e9a2f0dc9b0a23ae5fc86391d3903467ce0bd5',probeSha:'23ec61d75bb0786ac5310b9da145547f516ed795'}})
const need=v=>{if(!v)throw Error('Unverified V29 successor historical performance origin')},h=b=>crypto.createHash('sha256').update(b).digest('hex'),stable=x=>Array.isArray(x)?x.map(stable):x&&typeof x==='object'?Object.fromEntries(Object.keys(x).sort().map(k=>[k,stable(x[k])])):x,same=(a,b)=>JSON.stringify(stable(a))===JSON.stringify(stable(b)),hex=(x,n=64)=>typeof x==='string'&&x.length===n&&/^[0-9a-f]+$/.test(x),rowKeys=['archive','manifest_sha256','report_sha256','log_name','report_name']
function select({root,canonicalRoot,rev,receiptBytes,variant,row,scope}){
  if(canonicalRoot!==C)return null // unchanged ordinary old route
  const digest=h(receiptBytes),r=exactReceipts[digest];if(!r)return null // preserve existing nonmatching policy behavior; no fallback to P
  need([C,W,DEPLOY].includes(root)&&[r.sourceSha,r.continuationSha].includes(rev)&&['assistant-off','assistant-on'].includes(variant))
  need(scope.schema==='reviewed-c67-active-performance-archive-transfer-scope-v1'&&scope.task===5539&&scope.source_root===P&&scope.destination_root===Q&&scope.source_untouched===true&&scope.files.length===1929&&scope.files.reduce((n,f)=>n+f.size,0)===136261817&&scope.objects.length===8&&scope.probe_sets.length===4)
  const match=scope.probe_sets.filter(p=>p.source_sha===r.sourceSha&&p.probe_sha===r.probeSha&&p.receipt_sha256===digest&&p.variant===variant);need(match.length===1&&rowKeys.every(k=>match[0][k]===row[k]));return match[0]
}
function readOwned(file,expected,max=4*1024*1024){const st=fs.lstatSync(file),meta=s=>[s.dev,s.ino,s.uid,s.gid,s.mode,s.nlink,s.size,s.mtimeMs,s.ctimeMs];need(st.isFile()&&!st.isSymbolicLink()&&st.uid===501&&st.nlink===1&&fs.realpathSync(file)===file&&st.size>0&&st.size<=max);const fd=fs.openSync(file,fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW|fs.constants.O_NONBLOCK);try{need(same(meta(st),meta(fs.fstatSync(fd))));const bytes=fs.readFileSync(fd);need(bytes.length===st.size&&h(bytes)===expected&&same(meta(st),meta(fs.fstatSync(fd)))&&same(meta(st),meta(fs.lstatSync(file))));return bytes}finally{fs.closeSync(fd)}}
function readOriginalProbeOrigin(root,canonicalRoot,rev,receiptBytes,variant,row){
  if(canonicalRoot!==C||!exactReceipts[h(receiptBytes)])return null
  need([C,W,DEPLOY].includes(root)&&fs.realpathSync(root)===root&&fs.realpathSync(C)===C);const git=args=>require('node:child_process').execFileSync('git',args,{cwd:root,stdio:['ignore','pipe','pipe'],maxBuffer:32*1024*1024})
  const head=git(['rev-parse','HEAD']).toString('utf8').trim(),transitionPath='config/reviewed-numeric-dependency-transition.json'
  const trackedTransition=git(['ls-tree','-z',head,'--',transitionPath]).toString('utf8')
  need(/^100644 blob [a-f0-9]{40}\tconfig\/reviewed-numeric-dependency-transition\.json\0$/.test(trackedTransition))
  const transition=JSON.parse(git(['show',head+':'+transitionPath]).toString('utf8'))
  if(require('./reviewedNumericDependencyContinuity5519').isCurrentOffOnlyHistoricalPerformanceSchema(transition.schema))
    require('./reviewedNumericDependencyContinuity5519').verifyCurrentOffOnlyHistoricalPerformanceContext(root,C,head)
  else need(require('./reviewedNumericUnpublishedV29Successor').verifyCurrentHistoricalPerformanceReadContext(root)===C)
  const old=require('./reviewedNumericC67UaRecovery'),runtime=require('./reviewedNumericV29RuntimeBinding'),e=Q+'/.codex-temp/deploy/dependency-transitions',load=d=>runtime.verifySealedJson(runtime.readRawEvidence(e,d,4*1024*1024),d),scope=load(SCOPE),transfer=load(TRANSFER),match=select({root,canonicalRoot,rev,receiptBytes,variant,row,scope});need(match)
  need(transfer.status==='PASS_ACTUAL_EXACT_PERFORMANCE_TRANSFER'&&transfer.scope_sha256===SCOPE&&transfer.pack_sha256===scope.pack_sha256&&transfer.source_untouched===true&&transfer.files_copied===1929&&transfer.bytes_copied===136261817&&transfer.fsck_exit===0&&same(transfer.exact_added_object_ids,scope.objects.map(o=>o.oid).sort()))
  old.validateIsolatedIndependent(load(transfer.independent_review_sha256),'performance-transfer',h(Buffer.from(JSON.stringify(stable(Object.fromEntries(Object.entries(transfer).filter(([k])=>k!=='independent_review_sha256')))))))
  const original=P+'/.codex-temp/deploy',dir='bundle-artifacts/'+row.archive, manifestName=dir+'/manifest.json',reportName=dir+'/budget-report.json';const selected=scope.files.filter(f=>f.path.startsWith(dir+'/')||f.path===row.log_name||f.path===row.report_name);need(selected.length===match.client_files+4);const by=new Map(selected.map(f=>[f.path,f]));need(by.size===selected.length);for(const [name,digest]of[[manifestName,row.manifest_sha256],[reportName,row.report_sha256],[row.report_name,row.report_sha256]])need(by.get(name)?.sha256===digest)
  const manifest=JSON.parse(readOwned(original+'/'+manifestName,row.manifest_sha256));need(manifest.context.layout.canonical_root===P&&manifest.report_sha256===row.report_sha256);const clients=Object.entries(manifest.files);need(clients.length===match.client_files&&clients.reduce((n,[,v])=>n+v.raw,0)===match.client_bytes);for(const [name,v]of clients){const f=by.get(dir+'/client/'+name);need(f&&f.sha256===v.sha256&&f.size===v.raw)}
  // The unchanged full archive verifier reads and hashes every original
  // client member, performs complete gzip/Brotli, route and cap measurements.
  // Check exact original immutable full log and both report bytes too.
  const log=by.get(row.log_name);need(log&&hex(log.sha256));readOwned(original+'/'+row.log_name,log.sha256,16*1024*1024);readOwned(original+'/'+reportName,row.report_sha256);readOwned(original+'/'+row.report_name,row.report_sha256);return P
}
module.exports={select,readOriginalProbeOrigin}
