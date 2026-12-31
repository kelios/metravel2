import fs from 'node:fs'
import path from 'node:path'

import {
  makeTempDir,
  removeDir,
  runIsolatedGit,
  runNodeCli,
  writeTextFile,
} from './cli-test-utils'

const repoRoot = path.resolve(__dirname, '../..')
const guardPath = path.join(repoRoot, 'scripts/guard-env-secrets.js')
const { findKeyLiterals, scanFiles } = require('../../scripts/guard-env-secrets')

// Образцы собираются при запуске: литерал формата ключа в самом тесте был бы
// нарушением того правила, которое тест проверяет (#3211).
const HEX40 = 'c0ffee12'.repeat(5)
const scanSource = (fileName: string, content: string) => {
  const tempRoot = makeTempDir('metravel-secret-guard-')
  const fixturePath = path.join(tempRoot, fileName)
  writeTextFile(fixturePath, content)
  try {
    const result = runNodeCli([guardPath, '--scan-file', fixturePath])
    return { status: result.status, output: `${result.stdout}\n${result.stderr}` }
  } finally {
    removeDir(tempRoot)
  }
}

describe('environment and secret guard', () => {
  it('passes for the tracked repository files', () => {
    const result = runNodeCli([guardPath])

    expect(result.status).toBe(0)
    expect(result.stderr).toBe('')
  })

  it('fails closed without printing a synthetic secret value', () => {
    const tempRoot = makeTempDir('metravel-secret-guard-')
    const fixturePath = path.join(tempRoot, 'runtime-config.yml')
    const sentinel = 'synthetic-private-value-never-print'
    writeTextFile(
      fixturePath,
      `METRAVEL_TASK_BOARD_API_TOKEN: ${sentinel}\n`,
    )

    try {
      const result = runNodeCli([guardPath, '--scan-file', fixturePath])
      const output = `${result.stdout}\n${result.stderr}`

      expect(result.status).toBe(1)
      expect(output).toContain('METRAVEL_TASK_BOARD_API_TOKEN')
      expect(output).not.toContain(sentinel)
    } finally {
      removeDir(tempRoot)
    }
  })
})

describe('key literals in source files (#3211)', () => {
  it('rejects a quoted 40-hex key in a script and reports the line, not the value', () => {
    const { status, output } = scanSource('update-some-quest.js', `// one-off\nconst TOKEN = '${HEX40}';\n`)

    expect(status).toBe(1)
    expect(output).toContain('update-some-quest.js:2: 40-hex key literal')
    expect(output).not.toContain(HEX40)
  })

  it.each([
    ['authorization header', `curl -H "Authorization: Token ${HEX40}" https://example.test/`, 'authorization header'],
    ['GitHub token', `export GH=${'ghp_'}${'a1B2'.repeat(9)}`, 'GitHub token'],
    ['Slack token', `slack: ${'xoxb-'}${'123456789012-'.repeat(2)}abcdef`, 'Slack token'],
    ['Stripe live key', `stripe = "${'sk_live_'}${'a1B2'.repeat(6)}"`, 'Stripe live key'],
    ['Telegram bot token', `bot ${'1234567890'}:${'AA'}${'h'.repeat(33)}`, 'Telegram bot token'],
    ['private key block', `${'-----BEGIN '}PRIVATE KEY-----\\n${'MIIEvQIBADANBgkqhkiG9w0BAQEF'.repeat(2)}`, 'private key block'],
    ['AWS access key id', `X-Amz-Credential=${'AKIA'}${'Q7ZXW2MB'.repeat(2)}%2F20260201%2Feu-north-1%2Fs3%2Faws4_request`, 'AWS access key id'],
    ['temporary AWS access key id', `aws_access_key_id = ${'ASIA'}${'Q7ZXW2MB'.repeat(2)}`, 'AWS access key id'],
  ])('rejects a %s in any text file, markdown included', (_name, line, reason) => {
    const { status, output } = scanSource('notes.md', `# Runbook\n\n${line}\n`)

    expect(status).toBe(1)
    expect(output).toContain(`notes.md:3: ${reason}`)
    expect(output).not.toContain(line)
  })

  it('does not take a git object id or a checksum for a key', () => {
    const source = [
      `const SHA = '${HEX40}'`,
      `const baseSha = "${HEX40}"`,
      `  commit: '${HEX40}',`,
      `const fileChecksum = \`${HEX40}\``,
      `// see https://example.test/blob/${HEX40}/src/he.js`,
      `const detector = /-----BEGIN PRIVATE KEY-----/`,
    ].join('\n')

    expect(findKeyLiterals(source)).toEqual([])
    expect(scanSource('pins.js', source).status).toBe(0)
  })

  // #3305: примеры из документации AWS оканчиваются на EXAMPLE — ими пишутся
  // фикстуры presigned-ссылок; настоящий идентификатор ловится в любом окружении.
  it('accepts the AWS documentation example key id and nothing shorter or longer by accident', () => {
    const docExample = `${'AKIA'}IOSFODNN7EXAMPLE`
    expect(findKeyLiterals(`const url = 'https://bucket.s3.amazonaws.com/a.jpg?X-Amz-Credential=${docExample}%2F20260201'`)).toEqual([])
    expect(scanSource('fixture.test.ts', `const id = '${docExample}'\n`).status).toBe(0)
    // Идентификатор-соседи IAM (`AIDA…`, `AROA…`) и обрывки ключами доступа не являются.
    expect(findKeyLiterals(`${'AKIA'}SHORT ${'AIDA'}${'Q7ZXW2MB'.repeat(2)} X${'AKIA'}${'Q7ZXW2MB'.repeat(2)}`)).toEqual([])
    // Окончание EXAMPLE не прикрывает строку, которая просто длиннее формата.
    expect(findKeyLiterals(`id=${'AKIA'}${'Q7ZXW2MB'.repeat(2)} tail=EXAMPLE`)).toEqual([{ line: 1, reason: 'AWS access key id literal' }])
  })

  it('keeps flagging a key whose name merely contains a git word', () => {
    expect(findKeyLiterals(`const shareToken = '${HEX40}'`)).toEqual([{ line: 1, reason: '40-hex key literal' }])
  })

  it('leaves bare commit references in prose alone', () => {
    expect(scanSource('CHANGELOG.md', `Fixed in \`${HEX40}\`.\n`).status).toBe(0)
  })
})


describe('reviewed V29 transition Git identities are not keys', () => {
  const V29_SHA = '2cc5b84b987c8bb096632f760e71d3ac347fb1f4'
  const FORWARD_PARENT_SHA = '8291247a5908cd55c71e8fa850a87eb4d61ab4f2'
  const SECOND_FORWARD_PARENT_SHA = 'aeabb62fb9762d4a8e19320dafbeb3f0da1e953f'
  const THIRD_FORWARD_PARENT_SHA = '1fed147c347b23a3a049fc2cab7b25271ee42e80'
  const FOURTH_FORWARD_PARENT_SHA = '176842cde5d4c2b155d5e397784b77a7b4a8d3d6'
  const FIFTH_FORWARD_PARENT_SHA = '021f7adbd1915ad25ee76d3f92ab629258081cdb'
  const SIXTH_FORWARD_PARENT_SHA = 'ba02692e8d73b5b6591da33cba06bb58845979a8'
  const C67_SHA = '5e7fcb263c461075d479f4512ea3ac73ec6cae9e'
  const C65_SHA = '04b3c87ba00e3a0d1d704e71e6a2afbe2e25fae1'
  const scope = 'config/reviewed-numeric-dependency-transition.json'
  const reference = '7d044735034360eacc0f9839a2f58354155c8b55ac14caaa006500042deb9373'
  const digest = 'a'.repeat(64)
  const hashes = (names: string[]) => Object.fromEntries(names.map((name) => [name, digest]))
  const placeholder = { schema: 'reviewed-v29-successor-proof-base-placeholder-v1', status: 'HOLD_OBSERVATION_BASE_ONLY',
    previous_main: V29_SHA, reference_sha256: reference }
  // Synthetic structural fixture only. This scanner does not certify release
  // evidence; the existing release verifier still authenticates every receipt.
  const final = { schema: 'reviewed-numeric-dependency-transition-c67-v29-continuation-v1', task: 5539,
    base_sha: C65_SHA, previous_main: V29_SHA, history: [V29_SHA, C67_SHA], reference_sha256: reference,
    proof_base_sha: 'b'.repeat(40), proof_base_tree: 'c'.repeat(40),
    ...hashes(['prior_transition_sha256', 'old_lock_sha256', 'new_lock_sha256', 'audit_policy_sha256',
      'historical_native_sha256', 'historical_off_sha256', 'historical_ci_sha256', 'historical_ci_job_sha256', 'historical_raw_audit_red_sha256']),
    dependency: { base_sha: C65_SHA, intermediate_sha: V29_SHA,
      ...hashes(['old_lock_sha256', 'intermediate_lock_sha256', 'new_lock_sha256', 'old_integrity_sha256', 'intermediate_integrity_sha256',
        'new_integrity_sha256', 'old_context_toolchain', 'intermediate_context_toolchain', 'new_context_toolchain', 'old_report_toolchain',
        'intermediate_report_toolchain', 'new_report_toolchain', 'old_growth_sha256', 'intermediate_growth_sha256', 'new_growth_sha256']) },
    evidence: hashes(['object_closure', 'raw_retained_before', 'raw_retained_after', 'raw_final_before', 'raw_final_after',
      'env_archive_before', 'env_archive_after', 'owner_lease', 'historical_transfer', 'install_log', 'install_exit', 'audit_log',
      'audit_exit', 'audit_raw', 'manifest_lock', 'install_lifecycle', 'registry_before', 'registry_after', 'backend_tracking',
      'generated_cache', 'new_moderate_adjudication', 'fresh_owner', 'independent_review']) }
  const json = (value: object) => JSON.stringify(value, null, 2) + '\n'
  const withRepo = (callback: (root: string) => void, missing = '') => {
    const root = fs.realpathSync(makeTempDir('metravel-reviewed-git-secret-guard-'))
    try {
      expect(runIsolatedGit(['init', '--quiet'], root).status).toBe(0)
      // Populate only the exact real public commit objects from the candidate's
      // repository. No mocked identity check, fetch, or mutation of the project.
      for (const sha of [SIXTH_FORWARD_PARENT_SHA, FIFTH_FORWARD_PARENT_SHA, FOURTH_FORWARD_PARENT_SHA, THIRD_FORWARD_PARENT_SHA, SECOND_FORWARD_PARENT_SHA, FORWARD_PARENT_SHA, V29_SHA, C67_SHA, C65_SHA]) {
        if (sha === missing) continue
        const raw = runIsolatedGit(['--no-replace-objects', 'cat-file', 'commit', sha], repoRoot)
        expect(raw.status).toBe(0)
        const rawPath = path.join(root, 'raw-commit')
        // Do not trim or normalize the raw commit. Git authenticates the UTF-8
        // roundtrip against its expected object id before using this fixture.
        writeTextFile(rawPath, raw.stdout)
        const imported = runIsolatedGit(['hash-object', '-t', 'commit', '-w', '--no-filters', rawPath], root)
        expect(imported.status).toBe(0)
        expect(imported.stdout.trim()).toBe(sha)
        const readback = runIsolatedGit(['--no-replace-objects', 'cat-file', 'commit', sha], root)
        expect(readback.status).toBe(0)
        expect(readback.stdout).toBe(raw.stdout)
      }
      callback(root)
    } finally { removeDir(root) }
  }
  const scan = (root: string, value: string, name = scope) => {
    writeTextFile(path.join(root, name), value)
    return scanFiles(root, [name])
  }

  it('classifies only precise placeholder/final Git fields with exact real Git parent objects', () => {
    withRepo((root) => {
      expect(scan(root, json(placeholder))).toEqual([])
      const forward = { ...final, schema: 'reviewed-numeric-dependency-transition-c67-v29-forward-829-v2', previous_main: FORWARD_PARENT_SHA, history: [FORWARD_PARENT_SHA, V29_SHA, C67_SHA], evidence: {...final.evidence, predecessor_publication_failure: digest} }
      expect(scan(root, json({...placeholder, previous_main: FORWARD_PARENT_SHA}))).toEqual([])
      expect(scan(root, json(forward))).toEqual([])
      const second = {...forward,schema:'reviewed-numeric-dependency-transition-c67-v29-forward-second-aeabb-v3',previous_main:SECOND_FORWARD_PARENT_SHA,history:[SECOND_FORWARD_PARENT_SHA,...forward.history],evidence:{...forward.evidence,second_predecessor_publication_failure:digest}}
      expect(scan(root,json({...placeholder,previous_main:SECOND_FORWARD_PARENT_SHA}))).toEqual([])
      expect(scan(root,json(second))).toEqual([])
      const third = {...second,schema:'reviewed-numeric-dependency-transition-c67-v29-forward-third-1fed-v4',previous_main:THIRD_FORWARD_PARENT_SHA,history:[THIRD_FORWARD_PARENT_SHA,...second.history],evidence:{...second.evidence,third_predecessor_publication_failure:digest}}
      expect(scan(root,json({...placeholder,previous_main:THIRD_FORWARD_PARENT_SHA}))).toEqual([])
      expect(scan(root,json(third))).toEqual([])
      expect(scan(root,json({...third,history:second.history}))).not.toEqual([])
      expect(scan(root,json({...third,evidence:second.evidence}))).not.toEqual([])
      const fourth = {...third,schema:'reviewed-numeric-dependency-transition-c67-v29-forward-fourth-176842-v5',previous_main:FOURTH_FORWARD_PARENT_SHA,history:[FOURTH_FORWARD_PARENT_SHA,...third.history],evidence:{...third.evidence,fourth_predecessor_publication_failure:digest}}
      expect(scan(root,json({...placeholder,previous_main:FOURTH_FORWARD_PARENT_SHA}))).toEqual([])
      expect(scan(root,json(fourth))).toEqual([])
      expect(scan(root,json({...fourth,history:third.history}))).not.toEqual([])
      expect(scan(root,json({...fourth,evidence:third.evidence}))).not.toEqual([])
      const fifth = {...fourth,schema:'reviewed-numeric-dependency-transition-c67-v29-forward-fifth-021f7-v6',previous_main:FIFTH_FORWARD_PARENT_SHA,history:[FIFTH_FORWARD_PARENT_SHA,...fourth.history],evidence:{...fourth.evidence,fifth_predecessor_publication_failure:digest}}
      expect(scan(root,json({...placeholder,previous_main:FIFTH_FORWARD_PARENT_SHA}))).toEqual([])
      expect(scan(root,json(fifth))).toEqual([])
      expect(scan(root,json({...fifth,history:fourth.history}))).not.toEqual([])
      expect(scan(root,json({...fifth,evidence:fourth.evidence}))).not.toEqual([])
      const sixth = {...fifth,schema:'reviewed-numeric-dependency-transition-c67-v29-forward-sixth-ba026-v7',previous_main:SIXTH_FORWARD_PARENT_SHA,history:[SIXTH_FORWARD_PARENT_SHA,...fifth.history],evidence:{...fifth.evidence,sixth_predecessor_publication_failure:digest}}
      expect(scan(root,json({...placeholder,previous_main:SIXTH_FORWARD_PARENT_SHA}))).toEqual([])
      expect(scan(root,json(sixth))).toEqual([])
      expect(scan(root,json({...sixth,history:fifth.history}))).not.toEqual([])
      expect(scan(root,json({...sixth,evidence:fifth.evidence}))).not.toEqual([])
      expect(scan(root,json({...second,history:forward.history}))).not.toEqual([])
      expect(scan(root,json({...second,evidence:forward.evidence}))).not.toEqual([])
      expect(scan(root, json({...forward, history: [FORWARD_PARENT_SHA, C67_SHA]}))).not.toEqual([])
      expect(scan(root, json(final))).toEqual([])
      // Agent-channel/context-free callers never acquire these file-specific positions.
      expect(findKeyLiterals(json(final))).toHaveLength(3)
      expect(scan(root, json(final), 'config/unrelated.json')).toHaveLength(3)
    })
  })
  it('fails closed on absent parent objects, noncanonical or malformed JSON and altered schema/identity/history', () => {
    withRepo((root) => {
      for (const value of [
        json({ ...placeholder, schema: 'unreviewed-schema' }), json({ ...placeholder, previous_main: HEX40 }),
        json({ ...final, task: 9999 }), json({ ...final, base_sha: HEX40 }),
        json({ ...final, history: [V29_SHA, HEX40] }), json({ ...final, history: [V29_SHA, C67_SHA, HEX40] }),
        json({ ...final, evidence: { ...final.evidence, extra: digest } }),
        json(final).replace('  "previous_main":', '   "previous_main":'),
        json(final).replace('  "history":', '  "previous_main": ' + JSON.stringify(V29_SHA) + ',\n  "history":'),
        json(final).slice(0, -3),
      ]) expect(scan(root, value).some((item: { reason: string }) => item.reason === '40-hex key literal')).toBe(true)
    })
    withRepo((root) => expect(scan(root, json(final))).toHaveLength(3), C67_SHA)
    withRepo((root) => expect(scan(root, json(placeholder))).toHaveLength(1), C65_SHA)
  })
  it('still catches same Git-ID bytes or other key bytes in credential contexts and never reveals them', () => {
    withRepo((root) => {
      const violations = scan(root, json({ ...final, evidence: { ...final.evidence, fresh_owner: V29_SHA } }))
      expect(violations.some((item: { reason: string }) => item.reason === '40-hex key literal')).toBe(true)
      const tokenContext = scan(root, json({ ...final, TOKEN: V29_SHA }))
      expect(tokenContext.some((item: { key?: string }) => item.key === 'TOKEN')).toBe(true)
      expect(scan(root, json({ ...final, evidence: { ...final.evidence, fresh_owner: 'Token ' + V29_SHA } }))
        .some((item: { reason: string }) => item.reason.startsWith('authorization header'))).toBe(true)
      expect(JSON.stringify([...violations, ...tokenContext])).not.toContain(V29_SHA)
    })
  })
})
