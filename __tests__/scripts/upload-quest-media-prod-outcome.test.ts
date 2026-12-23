import fs from 'node:fs'
import path from 'node:path'
import { copyScriptWithLocalRequires, makeTempDir, runNodeCli } from './cli-test-utils'

type Target = { script: string; questId: string; assets: string; missingOnly: boolean; multi?: boolean }
const scripts = [
  { script: 'upload-quest-media-prod.js', questId: 'warsaw-syrenka', assets: 'warsawSyrenka', missingOnly: false },
  { script: 'upload-missing-quest-covers-prod.js', questId: 'minsk-batleyka-star', assets: 'minskBatleykaStar', missingOnly: true },
] as const

type Call = { method: string; url: string; fields: string[] }

function run(target: Target, mode: string, args = ['--apply']) {
  const dir = makeTempDir('quest-prod-outcome-')
  try {
    copyScriptWithLocalRequires(dir, `scripts/${target.script}`)
    const coverDir = path.join(dir, 'assets/quests', target.assets)
    fs.mkdirSync(coverDir, { recursive: true })
    const png = Buffer.alloc(33)
    Buffer.from('89504e470d0a1a0a', 'hex').copy(png)
    png.writeUInt32BE(13, 8)
    png.write('IHDR', 12)
    png.writeUInt32BE(1536, 16)
    png.writeUInt32BE(1024, 20)
    fs.writeFileSync(path.join(coverDir, 'cover.png'), png)
    if (target.multi) {
      // Only the copied fixture adds a step image; current source registry has none.
      const scriptPath = path.join(dir, 'scripts', target.script)
      const source = fs.readFileSync(scriptPath, 'utf8')
      const next = source.replace("stepImages: {},\n        finaleVideo: 'krakowDragon.mp4'", "stepImages: { first: 'step.png' },\n        finaleVideo: 'krakowDragon.mp4'")
      expect(next).not.toBe(source)
      fs.writeFileSync(scriptPath, next)
      fs.writeFileSync(path.join(coverDir, 'step.png'), png)
      fs.writeFileSync(path.join(coverDir, 'krakowDragon.mp4'), 'video fixture')
    }
    const preload = path.join(dir, 'fetch.cjs')
    const callLog = path.join(dir, 'calls.json')
    fs.writeFileSync(preload, `
      const fs = require('node:fs');
      const calls = [];
      const mode = ${JSON.stringify(mode)};
      const target = ${JSON.stringify(target)};
      let wrote = false, patchSent = false;
      const writes = new Set();
      const before = target.missingOnly ? null : '/old.webp';
      process.on('exit', () => fs.writeFileSync(${JSON.stringify(callLog)}, JSON.stringify(calls)));
      global.fetch = async (url, options = {}) => {
        const method = options.method || 'GET';
        const fields = options.body ? Array.from(options.body.keys()) : [];
        calls.push({ method, url: String(url), fields });
        const ok = data => ({ok:true,status:200,json:async()=>data});
        const fail = status => ({ok:false,status,text:async()=> 'refused'});
        if (target.multi) {
          if (method === 'PATCH') {
            if (mode === 'stale-before' && fields[0] !== 'cover_image') {
              throw Object.assign(new Error('timeout'), {name:'TimeoutError'});
            }
            writes.add(fields[0]);
            return {ok:true,status:200,json:async()=>{throw new Error('PATCH body is not proof of write')}};
          }
          // The first cover write is followed by a concurrent change to the
          // step/video URLs. A fresh before snapshot sees it; using the initial
          // bundle would wrongly credit that concurrent change to our failed write.
          const afterCover = writes.has('cover_image');
          const external = afterCover && mode === 'stale-before';
          const changedIdentity = afterCover && mode === 'changed-identity';
          return ok({id:101,quest_id:target.questId,cover_url:afterCover?'/new.webp':'/old.webp',
            steps:[{id:201,step_id:changedIdentity?'other':'first',image_url:writes.has('image')?'/own-step.webp':external?'/external-step.webp':'/old-step.webp'}],
            finale:{id:changedIdentity?302:301,video_url:writes.has('video')?'/own-video.mp4':external?'/external-video.mp4':'/old-video.mp4'}});
        }
        if (method === 'PATCH') {
          patchSent = true;
          if (mode === 'definite-reject') return fail(400);
          if (mode === 'timeout-lost') throw Object.assign(new Error('timeout'), {name:'TimeoutError'});
          if (mode === 'timeout-written' || mode === 'gateway-written' || mode === 'success' || mode === 'readback-fails' || mode === 'empty' || mode === 'wrong-identity') wrote = true;
          if (mode === 'gateway-written') return fail(504);
          if (mode === 'timeout-written') throw Object.assign(new TypeError('fetch failed'), {cause:{code:'UND_ERR_HEADERS_TIMEOUT'}});
          return {ok:true,status:200,json:async()=>{throw new Error('PATCH body is not proof of write')}};
        }
        // The catalog can be stale; honor exact bundle cover immediately before PATCH.
        if (target.missingOnly && String(url).endsWith('/api/quests/')) return ok([{id:101,quest_id:target.questId,cover_url:before}]);
        if (mode === 'readback-fails' && patchSent) return fail(503);
        if (mode === 'missing-state') return ok({id:101,steps:[]});
        return ok({id: mode === 'wrong-identity' && patchSent ? 102 : 101,
          cover_url: mode === 'existing-detail' ? '/already.webp' : wrote ? (mode === 'empty' ? '' : '/new.webp') : before, steps:[]});
      }
    `)
    const result = runNodeCli(['--require', preload, path.join(dir, 'scripts', target.script),
      '--api-url=http://localhost:8000', `--quest-id=${target.questId}`, '--token=test', ...args],
    { QUEST_MEDIA_CONFIRM_DELAY_MS: '0' })
    return { ...result, calls: JSON.parse(fs.readFileSync(callLog, 'utf8')) as Call[] }
  } finally { fs.rmSync(dir, { recursive: true, force: true }) }
}

describe.each(scripts)('$script exact media outcome (#5302)', target => {
  it.each(['success', 'timeout-written', 'gateway-written'])('one PATCH plus exact readback confirms %s', mode => {
    const result = run(target, mode)
    expect(result.status).toBe(0)
    expect(result.stdout).toContain(mode === 'success' ? 'записано' : 'запись прошла')
    const patch = result.calls.filter(call => call.method === 'PATCH')
    expect(patch).toHaveLength(1)
    expect(patch[0]).toEqual({ method: 'PATCH', url: 'http://localhost:8000/api/quests/101/', fields: ['cover_image'] })
    const position = result.calls.indexOf(patch[0])
    expect(result.calls[position - 1]).toMatchObject({ method: 'GET', url: `http://localhost:8000/api/quests/by-quest-id/${target.questId}/` })
    expect(result.calls[position + 1]).toMatchObject({ method: 'GET', url: `http://localhost:8000/api/quests/by-quest-id/${target.questId}/` })
  })

  it.each(['ignored', 'empty', 'readback-fails', 'wrong-identity', 'timeout-lost', 'definite-reject'])('does not print success and returns nonzero on %s', mode => {
    const result = run(target, mode)
    expect(result.status).toBe(1)
    expect(result.stderr).toContain('Не подтверждено загрузок: 1')
    expect(result.stdout).not.toContain('uploaded cover')
    expect(result.stdout).not.toContain('✅ cover')
    expect(result.calls.filter(call => call.method === 'PATCH')).toHaveLength(1)
    if (mode === 'timeout-lost') expect(result.stderr).toContain('контрольных чтений: 3')
    if (mode === 'readback-fails' || mode === 'wrong-identity') expect(result.stderr).toContain('исход неизвестен')
  })

  it('refuses PATCH without before state', () => {
    const result = run(target, 'missing-state')
    expect(result.status).toBe(1)
    expect(result.calls.every(call => call.method !== 'PATCH')).toBe(true)
  })

  it('dry run never writes', () => {
    const result = run(target, 'success', ['--dry-run'])
    expect(result.status).toBe(0)
    expect(result.calls.every(call => call.method !== 'PATCH')).toBe(true)
  })
})

it('missing-covers path skips a cover that appears in the exact detail before PATCH', () => {
  const result = run(scripts[1], 'existing-detail')
  expect(result.status).toBe(0)
  expect(result.stdout).toContain('cover_url appeared before upload')
  expect(result.calls.every(call => call.method !== 'PATCH')).toBe(true)
})

const multi: Target = {
  script: 'upload-quest-media-prod.js', questId: 'krakow-dragon', assets: 'krakowDragon',
  missingOnly: false, multi: true,
}

it('reads each exact cover, step and finale immediately before and after each PATCH', () => {
  const result = run(multi, 'success')
  expect(result.status).toBe(0)
  const patches = result.calls.filter(call => call.method === 'PATCH')
  expect(patches.map(call => [call.url, call.fields])).toEqual([
    ['http://localhost:8000/api/quests/101/', ['cover_image']],
    ['http://localhost:8000/api/quest-steps/201/', ['image']],
    ['http://localhost:8000/api/quest-finales/301/', ['video']],
  ])
  for (const patch of patches) {
    const position = result.calls.indexOf(patch)
    for (const adjacent of [position - 1, position + 1]) {
      expect(result.calls[adjacent]).toMatchObject({
        method: 'GET', url: 'http://localhost:8000/api/quests/by-quest-id/krakow-dragon/',
      })
    }
  }
})

it('does not attribute a pre-PATCH concurrent step/video URL change to our timed-out write', () => {
  const result = run(multi, 'stale-before')
  expect(result.status).toBe(1)
  expect(result.stderr).toContain('Не подтверждено загрузок: 2')
  expect(result.stdout).toContain('✅ cover')
  expect(result.stdout).not.toContain('✅ step')
  expect(result.stdout).not.toContain('✅ video')
  expect(result.calls.filter(call => call.method === 'PATCH')).toHaveLength(3)
  expect(result.stderr.match(/контрольных чтений: 3/g)).toHaveLength(2)
})

it('never PATCHes a stale step logical identity or replaced finale identity', () => {
  const result = run(multi, 'changed-identity')
  expect(result.status).toBe(1)
  expect(result.stderr).toContain('Не подтверждено загрузок: 2')
  expect(result.calls.filter(call => call.method === 'PATCH').map(call => call.fields)).toEqual([['cover_image']])
})
