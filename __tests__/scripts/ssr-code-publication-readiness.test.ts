/** @jest-environment node */

import fs from 'node:fs';
import path from 'node:path';
import { makeTempDir, removeDir, runCli, startStubServer, type StubServer } from './cli-test-utils';

const sha = 'a'.repeat(40);
const source = fs.readFileSync(path.resolve('build-prod.sh'), 'utf8');
const { redirects } = JSON.parse(fs.readFileSync(path.resolve('scripts/seo-redirects.json'), 'utf8')) as {
  redirects: { from: string; to: string }[];
};
const legacyRedirects = redirects.map(({ from, to }) => [from, to]);
// These legacy publisher scenarios exercise the remote stage/verify/rollback
// protocol, not the canonical compiler. Stub only the new local prerequisite
// at its exact CLI boundary, assert its ordering, and test actual no-context
// refusal in deploy-prod.test.ts in a separate committed fixture repository.
const prepublicationStub = `node() {
  case "$1" in
    scripts/lib/granularNumericReleaseEvidence.js)
      printf '%s\\n' prepublication >> "$SSR_PIPELINE_ACTIONS"
      if [ "\${SSR_PIPELINE_PREPUBLICATION_REFUSED:-0}" = 1 ]; then return 1; fi;;
    *) "$SSR_PIPELINE_NODE" "$@";;
  esac
}`;
const shellFunction = (name: string) => {
  const start = source.indexOf(`${name}() {`);
  const end = source.indexOf('\n}\n', start);
  if (start < 0 || end < 0) throw new Error(`Missing real build function ${name}`);
  return source.slice(start, end + 3);
};

describe('actual code publisher and verifier protocol during a concurrent content refresh', () => {
  let fixture: string;
  let server: StubServer;
  beforeEach(async () => {
    fixture = makeTempDir('run-', { root: path.resolve('.codex-temp/ssr-code-publication') });
    const fakeBash = `#!/bin/sh
printf '%s\\n' "$2" >> "$SSR_PIPELINE_ACTIONS"
case "$2" in
stage) if [ "$SSR_PIPELINE_STAGE_REFUSED" = 1 ]; then echo 'web-ssr release refused: ValueError: immutable release already exists with different content' >&2; exit 1; fi;;
capability) printf '%s\\n' '{"schema_version":2,"available":true,"enabled":true,"quest_web":{"schema_version":2,"builder_schema":2,"refresh_max_age_seconds":30,"control_path":"/quests/7/fixture-city-walk"}}';;
verify-code) if [ "$SSR_PIPELINE_BAD_PROOF" = 1 ]; then renderer=bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb; else renderer=${sha}; fi
printf '{"schema_version":1,"status":"ok","sha":"${sha}","client_sha":"${sha}","renderer_sha":"%s","dirty":false}\\n' "$renderer";;
esac
`;
    fs.writeFileSync(path.join(fixture, 'bash'), fakeBash, { mode: 0o755 });
    server = await startStubServer(`
const http = require('node:http');
const sha = ${JSON.stringify(sha)};
const legacyRedirects = new Map(${JSON.stringify(legacyRedirects)});
const articleLoaderPrefix = '/_expo/loaders/(tabs)/travels/';
let catalogResponse, questResponse;
let articleReads = 0;
const releaseBoth = () => {
  if (!catalogResponse || !questResponse) return;
  catalogResponse.setHeader('Content-Type', 'application/json');
  catalogResponse.end(JSON.stringify({results:[{slug:'example'}]}));
  questResponse.writeHead(503, {'Content-Type':'application/json','Retry-After':'5'});
  questResponse.end(JSON.stringify({schema_version:2,state:'temporary_failure',kind:'detail',locale:'ru',page:null,versions:[],error_code:'refresh_pending',source_checked_at:1000,source_age_seconds:2}));
  catalogResponse = questResponse = null;
};
const server = http.createServer((req, res) => {
  const origin = 'http://' + req.headers.host;
  const { pathname, searchParams } = new URL(req.url, origin);
  res.setHeader('Cache-Control', 'no-store');
  if (pathname.startsWith(articleLoaderPrefix)) {
    const slug = decodeURIComponent(pathname.slice(articleLoaderPrefix.length));
    const canonicalSlug = legacyRedirects.get(slug);
    if (!canonicalSlug || searchParams.get('returnTo') !== '/search') {
      res.writeHead(404).end();
      return;
    }
    res.writeHead(200, {'Content-Type':'application/json','X-Metravel-Ssr-Source':sha});
    res.end(JSON.stringify({travel:{id:1,slug:canonicalSlug,description:'Published article.'}}));
    return;
  }
  if (pathname === '/api/travels/') {
    // Neither probe can complete before the other has started.
    catalogResponse = res;
    releaseBoth();
    return;
  }
  if (pathname.startsWith('/api/quests/web/')) {
    questResponse = res;
    releaseBoth();
    return;
  }
  if (pathname !== '/travels/example') {
    res.writeHead(404).end();
    return;
  }
  const canonical = origin + '/travels/example';
  const {state, reason} = JSON.parse(require('node:fs').readFileSync(${JSON.stringify(path.join(fixture, 'state'))}, 'utf8'));
  const graph = {'@graph':[{'@type':'Article',headline:'Article',url:canonical,mainEntityOfPage:canonical},{'@type':'BreadcrumbList',itemListElement:[{item:canonical}]}]};
  if (state === 'available') {
    res.setHeader('Cache-Control', 'public, max-age=60');
    res.setHeader('X-Cache-Status', ++articleReads === 1 ? 'MISS' : 'HIT');
  }
  res.writeHead(200, {'Content-Type':'text/html','X-Metravel-Ssr-Source':sha,'X-Metravel-Travel-Graph-State':state,'Retry-After':'5'});
  res.end('<html><head><link rel="canonical" href="'+canonical+'"></head><body><h1>Article</h1><div data-ssr-html-island="description"><p>Published body remains available.</p></div><section data-travel-link-graph="'+state+'" data-travel-graph-error="'+reason+'"></section><script type="application/ld+json" data-seo-jsonld="travel-article">'+JSON.stringify(graph)+'</script></body></html>');
}); server.listen(0,'127.0.0.1',()=>console.log('PORT='+server.address().port));
`, fixture);
  });
  afterEach(() => { server?.stop(); removeDir(fixture); });

  it.each([
    { bad: false, state: 'pending', reason: 'refresh_pending', rollback: false },
    { bad: false, state: 'available', reason: '', rollback: false },
    { bad: true, state: 'pending', reason: 'refresh_pending', rollback: true },
    { bad: false, state: 'error', reason: 'invalid_graph_response', rollback: true },
  ])('publishes or rolls back through the real shell and CLI according to the proved failure: %j', ({ bad, state, reason, rollback }) => {
    fs.writeFileSync(path.join(fixture, 'state'), JSON.stringify({ state, reason }));
    const runner = path.join(fixture, 'publish.sh');
    fs.writeFileSync(runner, `set -euo pipefail
node() {
  case "$1" in
    scripts/lib/granularNumericReleaseEvidence.js) printf '%s\\n' prepublication >> "$SSR_PIPELINE_ACTIONS";;
    scripts/verify-live-*.js) "$SSR_PIPELINE_NODE" "$@" --origin "$SSR_PIPELINE_ORIGIN";;
    # #3307: the live-revision check before the switch has its own tests
    # (deploy-publish-race.test.ts); here production serves an ancestor.
    scripts/assert-deployable-source.js) printf '%s\\n' ${'b'.repeat(40)};;
    *) "$SSR_PIPELINE_NODE" "$@";;
  esac
}
${shellFunction('verify_deployment_runtime')}
${shellFunction('defer_signals')}
${shellFunction('resume_signals')}
${shellFunction('rollback_unconfirmed_release')}
stage() { :; }
${shellFunction('deploy_prod')}
deploy_prod prod
`);
    const actions = path.join(fixture, 'actions');
    const result = runCli('/bin/bash', [runner], { cwd: process.cwd(), timeoutMs: 10000, env: {
      PATH: `${fixture}${path.delimiter}${process.env.PATH}`, SSR_PIPELINE_ACTIONS: actions,
      SSR_PIPELINE_BAD_PROOF: bad ? '1' : '0', SSR_PIPELINE_NODE: process.execPath,
      SSR_PIPELINE_ORIGIN: server.origin, SSR_CODE_RELEASE: '1', BUILD_SOURCE_SHA: sha, SSR_RELEASE_DIR: fixture,
    } });
    if (!fs.existsSync(actions)) throw new Error(result.stderr || result.stdout || 'Publisher did not invoke its transport');
    const calls = fs.readFileSync(actions, 'utf8').trim().split('\n');
    // The first capability read decides the publication id before the switch (#3334).
    expect(calls).toEqual(['prepublication', 'stage', 'capability', 'publish-code', 'capability', 'verify-code', rollback ? 'rollback-code' : 'finalize-code']);
    expect(result.stdout).toContain('⏱ SSR capability:');
    expect(result.stdout).toContain('⏱ SSR release: verify-code=');
    if (rollback) {
      expect(result.status).not.toBe(0);
      expect(result.stderr).toContain(bad
        ? 'The active client and healthy renderer must independently match the clean source SHA'
        : 'Article discovery has a code/schema contract failure');
    } else {
      expect(result.stderr).toBe('');
      expect(result.status).toBe(0);
      expect(result.stdout).toMatch(/⏱ SSR article: legacy-loaders=.*catalog=.*document=.*attempts=1, HTTP 502\/503=0/);
      if (state === 'available') {
        expect(result.stdout).toContain('Rendered article and guest cache match');
        expect(result.stdout).toMatch(/⏱ SSR article: .*guest-HIT=.*\/1, attempts=1/);
      } else {
        expect(result.stdout).toMatch(/\[web-ssr-readiness\].*content=pending/);
      }
      expect(result.stdout).toMatch(/\[quest-ssr-readiness\].*content=pending/);
      expect(result.stdout).toMatch(/⏱ SSR quest: publication=.*attempts=1, HTTP 502\/503=1/);
    }
  });

  it('stops with a non-zero code and a reason line when the server refuses the stage (#2930)', () => {
    const runner = path.join(fixture, 'stage-refused.sh');
    fs.writeFileSync(runner, `set -euo pipefail
${prepublicationStub}
${shellFunction('verify_deployment_runtime')}
stage() { :; }
${shellFunction('deploy_prod')}
deploy_prod prod
`);
    const actions = path.join(fixture, 'actions');
    const result = runCli('/bin/bash', [runner], { cwd: process.cwd(), timeoutMs: 10000, env: {
      PATH: `${fixture}${path.delimiter}${process.env.PATH}`, SSR_PIPELINE_ACTIONS: actions,
      SSR_PIPELINE_STAGE_REFUSED: '1', SSR_PIPELINE_NODE: process.execPath, SSR_CODE_RELEASE: '1', BUILD_SOURCE_SHA: sha, SSR_RELEASE_DIR: fixture,
    } });
    expect(result.status).not.toBe(0);
    expect(result.stdout).toContain(`Сервер отклонил релиз ${sha.slice(0, 9)} на stage`);
    expect(fs.readFileSync(actions, 'utf8').trim().split('\n')).toEqual(['prepublication', 'stage']);
  });

  it('stops before the first remote stage when the local stable numeric prerequisite rejects', () => {
    const runner = path.join(fixture, 'prepublication-refused.sh');
    fs.writeFileSync(runner, `set -euo pipefail
${prepublicationStub}
${shellFunction('verify_deployment_runtime')}
stage() { :; }
${shellFunction('deploy_prod')}
deploy_prod prod
`);
    const actions = path.join(fixture, 'actions');
    const result = runCli('/bin/bash', [runner], { cwd: process.cwd(), timeoutMs: 10000, env: {
      PATH: `${fixture}${path.delimiter}${process.env.PATH}`, SSR_PIPELINE_ACTIONS: actions,
      SSR_PIPELINE_PREPUBLICATION_REFUSED: '1', SSR_PIPELINE_NODE: process.execPath,
      SSR_CODE_RELEASE: '1', BUILD_SOURCE_SHA: sha, SSR_RELEASE_DIR: fixture,
    } });
    expect(result.status).not.toBe(0);
    expect(fs.readFileSync(actions, 'utf8').trim().split('\n')).toEqual(['prepublication']);
  });

  it('refuses any publication that is not the prod SSR release (#2766)', () => {
    const runner = path.join(fixture, 'refuse.sh');
    fs.writeFileSync(runner, `set -euo pipefail
${shellFunction('verify_deployment_runtime')}
stage() { :; }
${shellFunction('deploy_prod')}
deploy_prod "$1"
`);
    const actions = path.join(fixture, 'actions');
    for (const [release, env] of [['0', 'prod'], ['1', 'dev']]) {
      const result = runCli('/bin/bash', [runner, env], { cwd: process.cwd(), timeoutMs: 10000, env: {
        PATH: `${fixture}${path.delimiter}${process.env.PATH}`, SSR_PIPELINE_ACTIONS: actions,
        SSR_CODE_RELEASE: release, BUILD_SOURCE_SHA: sha, SSR_RELEASE_DIR: fixture,
      } });
      expect(result.status).not.toBe(0);
      expect(result.stdout).toContain('только SSR-релиз prod');
      expect(fs.existsSync(actions)).toBe(false);
    }
  });
});
