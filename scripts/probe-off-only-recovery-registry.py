# Read-only remote probe template, actual prior SHA bound exactly once by the
# reviewed private collector before SSH. No rollout, no writes, no secrets.
import base64,datetime,hashlib,json,os,pathlib,re,stat,subprocess
root=pathlib.Path('/home/sx3/metravel')
unpublished_sha='09d67d2b7e3fb0de2331a8dab4ec915a0f02ac54'; unpublished_prior_sha='54e3b36aed3f58947339403401a47ca8f16ba4cb'
anchor_sha='5a018a00a22368de5637029d6cb521212015ae38'; previous_sha='6931612282bc7d6172f61e6cfa26a0859614bda7'; candidate_sha='__ACTUAL_PRIOR_SHA__'; transport_parent_sha='2f6aacea4e6ec0876dd52d872f9885c9506e5856'; transport_ancestor_sha='d8eb7bac704cfae9b4c7e0befd6d054c11bbdabf'; transport_earlier_ancestor_sha='3cdd5fbecb7864e2017c4d3f945f8d8e31b4ad7e'
be_sha='1505fc49dce6bed27c040f8c6861af86162381a4'; helper_sha='56e70c7e224e885591943b22088ddb2ffefef564830c56a11f10ff71dee3470d'; marker_sha='d987079ea98192201d5f6ad16908f06536bb129fcb03eda773d94d9c7d898583'; publication_id='00bd9d7639e00cefa7f6d7677a33d32d'
def need(ok):
 if not ok: raise SystemExit('HOLD: unverified actual accepted OFF registry')
def sha(b):return hashlib.sha256(b).hexdigest()
def fp(s):return (s.st_dev,s.st_ino,s.st_uid,s.st_gid,s.st_mode,s.st_nlink,s.st_size,s.st_mtime_ns,s.st_ctime_ns)
def read_regular(p,limit):
 s=p.lstat();need(stat.S_ISREG(s.st_mode) and p.resolve(strict=True)==p and 0<s.st_size<=limit)
 fd=os.open(p,os.O_RDONLY|os.O_NOFOLLOW|os.O_NONBLOCK)
 with os.fdopen(fd,'rb') as f:
  need(fp(os.fstat(f.fileno()))==fp(s));b=f.read(limit+1);need(len(b)==s.st_size and fp(os.fstat(f.fileno()))==fp(s))
 need(fp(p.lstat())==fp(s));return b,fp(s)
def absent(p):
 need(not os.path.lexists(p))
 try:p.lstat()
 except FileNotFoundError:pass
 else:need(False)
 need(not os.path.exists(p) and not os.path.lexists(p))
def candidate_absent(candidate=candidate_sha):
 for p in (receipts/(candidate+'.json'),releases/candidate):absent(p)
 return {'sha':candidate,'receipt_exists':False,'receipt_lexists':False,'release_exists':False,'release_lexists':False}
def head():return subprocess.check_output(['git','rev-parse','HEAD'],cwd=root,text=True,timeout=5).strip()
need(re.fullmatch(r'[0-9a-f]{40}',candidate_sha) and candidate_sha not in (unpublished_sha,unpublished_prior_sha,anchor_sha,previous_sha,transport_parent_sha,transport_ancestor_sha,transport_earlier_ancestor_sha) and root.resolve(strict=True)==root and head()==be_sha)
helper=root/'deploy/prod/web_ssr_release.py';hb,hfp=read_regular(helper,2*1024*1024);need(sha(hb)==helper_sha)
private=root/'web-ssr';releases=private/'releases';receipts=private/'receipts';ptr=private/'current';active=releases/anchor_sha;bridge=root/'static/dist'
dirs={p:fp(p.lstat()) for p in (root,private,releases,receipts,active,active/'client')}
for p in dirs:need(stat.S_ISDIR(p.lstat().st_mode) and p.resolve(strict=True)==p)
prefix='__ACTUAL_RETRY_PREFIX__'.split('|')
need(len(prefix)>=3 and re.fullmatch('[0-9a-f]{64}',prefix[0]))
need(len(prefix[1:])==len(set(prefix[1:])) and candidate_sha not in prefix[1:])
need(all(re.fullmatch('[0-9a-f]{40}',x) for x in prefix[1:]))
def retry_absence():
 return {'schema':'reviewed-local-off-retry-v1','head_sha256':prefix[0],'absent':[candidate_absent(x) for x in prefix[1:]]}
history=retry_absence()
failed=candidate_absent(unpublished_sha); abandoned=candidate_absent(unpublished_prior_sha); pre=candidate_absent(); transport_pre=candidate_absent(transport_parent_sha); ancestor_pre=candidate_absent(transport_ancestor_sha); earlier_ancestor_pre=candidate_absent(transport_earlier_ancestor_sha); ps=fp(ptr.lstat());bs=fp(bridge.lstat());need(stat.S_ISLNK(ptr.lstat().st_mode) and ptr.resolve(strict=True)==active and stat.S_ISLNK(bridge.lstat().st_mode) and os.readlink(bridge)=='../web-ssr/current/client' and bridge.resolve(strict=True)==active/'client')
marker,mfp=read_regular(active/'client/.build-source.json',4096);m=json.loads(marker);need(m['sha']==anchor_sha and m['dirty'] is False and m['deploy'] is True and m['ok'] is True and sha(marker)==marker_sha)
rp=receipts/(anchor_sha+'.json');raw,rfp=read_regular(rp,65536);r=json.loads(raw);need(r['sha']==anchor_sha and r['state']=='finalized' and r['mode']=='code' and r['schema_version']==2 and r['previous']==previous_sha and r['restore']==previous_sha and r['publication']==publication_id and r['previous_client']==r['restore_client']=='../web-ssr/current/client')
need(retry_absence()==history and candidate_absent(unpublished_sha)==failed and candidate_absent(unpublished_prior_sha)==abandoned and candidate_absent()==pre and candidate_absent(transport_parent_sha)==transport_pre and candidate_absent(transport_ancestor_sha)==ancestor_pre and candidate_absent(transport_earlier_ancestor_sha)==earlier_ancestor_pre and head()==be_sha and fp(helper.lstat())==hfp and fp(ptr.lstat())==ps and ptr.resolve(strict=True)==active and fp(bridge.lstat())==bs and fp((active/'client/.build-source.json').lstat())==mfp and fp(rp.lstat())==rfp and all(fp(p.lstat())==before for p,before in dirs.items()))
need(retry_absence()==history and candidate_absent(unpublished_sha)==failed and candidate_absent(unpublished_prior_sha)==abandoned and candidate_absent()==pre and candidate_absent(transport_parent_sha)==transport_pre and candidate_absent(transport_ancestor_sha)==ancestor_pre and candidate_absent(transport_earlier_ancestor_sha)==earlier_ancestor_pre and all(fp(p.lstat())==before for p,before in dirs.items()))
accepted={'sha':anchor_sha,'state':'finalized','mode':'code','receipt_exists':True,'release_exists':True,'publication':publication_id,'receipt_sha256':sha(raw)}
print(json.dumps({'schema':'reviewed-off-only-recovery-current-registry-v1','observed_at':datetime.datetime.now(datetime.timezone.utc).isoformat(),'current_sha':anchor_sha,'client_marker_sha256':sha(marker),'backend_sha':be_sha,'publication_helper_sha256':helper_sha,'accepted_release':accepted,'candidate_absent':pre,'unpublished_absent':failed,'unpublished_prior_absent':abandoned,'transport_parent_absent':transport_pre,'transport_ancestor_absent':ancestor_pre,'transport_earlier_ancestor_absent':earlier_ancestor_pre,'retry_history':history,'accepted_receipt_base64':base64.b64encode(raw).decode()},indent=2))
