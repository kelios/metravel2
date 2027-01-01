import { runCli } from './cli-test-utils'
import { readFileSync } from 'node:fs'

const template = readFileSync('scripts/probe-off-only-current-registry.py', 'utf8')

// Exercise the actual filesystem checks with private synthetic paths and no server.
it('rejects all six held commits as candidates, active releases, receipts or dangling links', () => {
  const script = String.raw`
import pathlib, sys, tempfile
src = sys.stdin.read()
assert src.count('held_absent()==held_pre') == 2
prefix = src.split('def head():')[0]
def expect_hold(fn):
    try:
        fn()
    except SystemExit as exc:
        assert 'HOLD' in str(exc)
    else:
        raise AssertionError('unexpected admission')
with tempfile.TemporaryDirectory(dir='.codex-temp') as folder:
    root = pathlib.Path(folder)
    receipts = root / 'receipts'
    releases = root / 'releases'
    for d in (receipts, releases): d.mkdir()
    context = dict(receipts=receipts, releases=releases)
    exec(prefix.replace('__ACTUAL_PRIOR_SHA__', '1'*40), context)
    held_commit_ids = ('1331488d3e8c981467ad2aa3a817229607f15efe', 'a143dcef27d0958a01b2d1319430c782107fb610', '50241c1c363fa4abf2df9c71af36c7bbfa92ed01', 'ef7991dc3ec727f595c0d52344baad93494c6a12', '8d7b9c7d0fb7dc9d6a6fdf7089f426c90246d8f4', 'be0f17c254156bfb13562f1487ad735a0f3aa291')
    probe = context['held_absent']
    assert [r['sha'] for r in probe()] == list(held_commit_ids)
    for oid in held_commit_ids:
        expect_hold(lambda: exec(prefix.replace('__ACTUAL_PRIOR_SHA__', oid), {}))
        for p in (receipts / (oid+'.json'), releases / oid):
            p.symlink_to(root / 'missing')
            expect_hold(probe)
            p.unlink()
            if p.parent == receipts:
                p.write_text('{}')
                expect_hold(probe)
                p.unlink()
            else:
                p.mkdir()
                expect_hold(probe)
                p.rmdir()
    assert len(probe()) == 6
print('verified')
`
  const result = runCli('python3', ['-I', '-B', '-c', script], { input: template })
  expect(result).toEqual({ status: 0, stdout: 'verified\n', stderr: '' })
})
