# Read-only remote probe template, actual prior SHA bound exactly once by the
# reviewed private collector before SSH. No rollout, no writes, no secrets.
import base64,datetime,hashlib,json,os,pathlib,re,stat,subprocess
root=pathlib.Path('/home/sx3/metravel')
anchor_sha='6931612282bc7d6172f61e6cfa26a0859614bda7'; previous_sha='193e6bb2295aebb827c3c30c55a5ef4918e1df5b'; candidate_sha='__ACTUAL_PRIOR_SHA__'; transport_parent_sha='2f6aacea4e6ec0876dd52d872f9885c9506e5856'; transport_ancestor_sha='d8eb7bac704cfae9b4c7e0befd6d054c11bbdabf'; transport_earlier_ancestor_sha='3cdd5fbecb7864e2017c4d3f945f8d8e31b4ad7e'
be_sha='1505fc49dce6bed27c040f8c6861af86162381a4'; helper_sha='56e70c7e224e885591943b22088ddb2ffefef564830c56a11f10ff71dee3470d'; marker_sha='69009f4d2e69f675335104517cdbe58d3ded8c0fe2bc42783df9ef8a6f7be606'; publication_id='b5c55d664eedb8df11b8b553e7e3d6f6'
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
need(re.fullmatch(r'[0-9a-f]{40}',candidate_sha) and candidate_sha not in (anchor_sha,previous_sha,transport_parent_sha,transport_ancestor_sha,transport_earlier_ancestor_sha) and root.resolve(strict=True)==root and head()==be_sha)
helper=root/'deploy/prod/web_ssr_release.py';hb,hfp=read_regular(helper,2*1024*1024);need(sha(hb)==helper_sha)
private=root/'web-ssr';releases=private/'releases';receipts=private/'receipts';ptr=private/'current';active=releases/anchor_sha;bridge=root/'static/dist'
dirs={p:fp(p.lstat()) for p in (root,private,releases,receipts,active,active/'client')}
for p in dirs:need(stat.S_ISDIR(p.lstat().st_mode) and p.resolve(strict=True)==p)
pre=candidate_absent(); transport_pre=candidate_absent(transport_parent_sha); ancestor_pre=candidate_absent(transport_ancestor_sha); earlier_ancestor_pre=candidate_absent(transport_earlier_ancestor_sha); ps=fp(ptr.lstat());bs=fp(bridge.lstat());need(stat.S_ISLNK(ptr.lstat().st_mode) and ptr.resolve(strict=True)==active and stat.S_ISLNK(bridge.lstat().st_mode) and os.readlink(bridge)=='../web-ssr/current/client' and bridge.resolve(strict=True)==active/'client')
marker,mfp=read_regular(active/'client/.build-source.json',4096);m=json.loads(marker);need(m['sha']==anchor_sha and m['dirty'] is False and m['deploy'] is True and m['ok'] is True and sha(marker)==marker_sha)
rp=receipts/(anchor_sha+'.json');raw,rfp=read_regular(rp,65536);r=json.loads(raw);need(r['sha']==anchor_sha and r['state']=='finalized' and r['mode']=='code' and r['schema_version']==2 and r['previous']==previous_sha and r['restore']==previous_sha and r['publication']==publication_id and r['previous_client']==r['restore_client']=='../web-ssr/current/client')
need(candidate_absent()==pre and candidate_absent(transport_parent_sha)==transport_pre and candidate_absent(transport_ancestor_sha)==ancestor_pre and candidate_absent(transport_earlier_ancestor_sha)==earlier_ancestor_pre and head()==be_sha and fp(helper.lstat())==hfp and fp(ptr.lstat())==ps and ptr.resolve(strict=True)==active and fp(bridge.lstat())==bs and fp((active/'client/.build-source.json').lstat())==mfp and fp(rp.lstat())==rfp and all(fp(p.lstat())==before for p,before in dirs.items()))
need(candidate_absent()==pre and candidate_absent(transport_parent_sha)==transport_pre and candidate_absent(transport_ancestor_sha)==ancestor_pre and candidate_absent(transport_earlier_ancestor_sha)==earlier_ancestor_pre and all(fp(p.lstat())==before for p,before in dirs.items()))
accepted={'sha':anchor_sha,'state':'finalized','mode':'code','receipt_exists':True,'release_exists':True,'publication':publication_id,'receipt_sha256':sha(raw)}
print(json.dumps({'schema':'reviewed-off-only-693161-current-registry-v1','observed_at':datetime.datetime.now(datetime.timezone.utc).isoformat(),'current_sha':anchor_sha,'client_marker_sha256':sha(marker),'backend_sha':be_sha,'publication_helper_sha256':helper_sha,'accepted_release':accepted,'candidate_absent':pre,'transport_parent_absent':transport_pre,'transport_ancestor_absent':ancestor_pre,'transport_earlier_ancestor_absent':earlier_ancestor_pre,'accepted_receipt_base64':base64.b64encode(raw).decode()},indent=2))
