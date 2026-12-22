const assert = require('node:assert/strict')
const { test } = require('node:test')
const fs = require('node:fs')
const path = require('node:path')
const { auditSkillFamily, skillMetadataErrors, codexAgentMetadataErrors, auditCodexAgentFamily } = require('./skill-catalog-validation')
const { syncDescriptions } = require('./sync-codex-agent-descriptions')

const skill = (name, description = 'Review project prompts.', body = 'Instructions.') =>
  `---\nname: ${name}\ndescription: ${description}\n---\n\n${body}\n`

const fixture = (t) => {
  const tempRoot = path.resolve(__dirname, '../../../../.codex-temp')
  fs.mkdirSync(tempRoot, { recursive: true })
  const root = fs.mkdtempSync(path.join(tempRoot, 'prompt-audit-test-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const shared = path.join(root, '.agents/skills')
  const claude = path.join(root, '.claude/skills')
  fs.mkdirSync(shared, { recursive: true })
  fs.mkdirSync(claude, { recursive: true })
  const write = (family, name, content) => {
    const dir = path.join(family, name)
    fs.mkdirSync(dir, { recursive: true })
    fs.writeFileSync(path.join(dir, 'SKILL.md'), content)
  }
  return { shared, claude, write }
}

test('rejects a skill name that does not match its directory', () => {
  assert.deepEqual(skillMetadataErrors(skill('wrong-name'), 'expected-name'), [
    'frontmatter name must match folder (expected-name)',
  ])
  assert.deepEqual(skillMetadataErrors(skill('"expected-name"'), 'expected-name'), [])
})

test('rejects absent or empty descriptions, including folded and YAML null values', () => {
  for (const description of ['', '""', "'   '", '|', '>', 'null', '~', '# omitted']) {
    assert.deepEqual(skillMetadataErrors(skill('example', description), 'example'), ['missing description'])
  }
  assert.deepEqual(skillMetadataErrors('---\nname: example\n---\n', 'example'), ['missing description'])
  assert.deepEqual(skillMetadataErrors('name: example\n', 'example'), ['missing YAML frontmatter'])
})

test('flags unquoted mapping separators in a catalog description', () => {
  assert.match(skillMetadataErrors(skill('example', 'Review: changed code'), 'example')[0], /quote a description/)
  for (const valid of ['"Review: changed code"', 'https://example.test', 'Review # note: limited', '>\n  Review: changed code']) {
    assert.deepEqual(skillMetadataErrors(skill('example', valid), 'example'), [])
  }
})

test('rejects a skill trigger placeholder that the skill loader cannot register', () => {
  assert.match(skillMetadataErrors(skill('badge', 'Значок за <действие>'), 'badge')[0], /angle brackets/)
})

test('counts folded Unicode descriptions and enforces the project budget', () => {
  assert.deepEqual(skillMetadataErrors(skill('example', `>\n  ${'я'.repeat(379)}`), 'example'), [])
  assert.equal(skillMetadataErrors(skill('example', '🧭'.repeat(381)), 'example').length, 1)
  assert.equal(skillMetadataErrors(skill('example', `>\n  ${'a'.repeat(190)}\n\n  ${'b'.repeat(190)}`), 'example').length, 1)
})

test('audits both skill families and reports drift only for existing mirrors', (t) => {
  const { shared, claude, write } = fixture(t)
  write(shared, 'matched', skill('matched'))
  write(claude, 'matched', skill('matched'))
  write(shared, 'changed', skill('changed'))
  write(claude, 'changed', skill('changed', undefined, 'Outdated instructions.'))
  write(shared, 'shared-only', skill('shared-only'))
  write(claude, 'claude-only', skill('claude-only'))
  assert.deepEqual(auditSkillFamily(shared), { count: 3, vendorCount: 0, mirrorCount: 0, errors: [] })
  const result = auditSkillFamily(claude, shared)
  assert.equal(result.count, 3)
  assert.equal(result.mirrorCount, 2)
  assert.deepEqual(result.errors, [{
    file: path.join(claude, 'changed/SKILL.md'),
    message: 'SKILL.md differs from canonical .agents/skills/changed/SKILL.md',
  }])
})

test('OpenSpec vendor variants skip drift and budget but retain required metadata checks', (t) => {
  const { shared, claude, write } = fixture(t)
  write(shared, 'openspec-propose', skill('openspec-propose', 'x'.repeat(500)))
  write(claude, 'openspec-propose', skill('openspec-propose', 'y'.repeat(500), 'Client variant.'))
  assert.deepEqual(auditSkillFamily(claude, shared), { count: 1, vendorCount: 1, mirrorCount: 0, errors: [] })
  write(claude, 'openspec-propose', skill('wrong-name', ''))
  assert.equal(auditSkillFamily(claude, shared).errors.length, 2)
  write(claude, 'openspec-project-custom', skill('openspec-project-custom', 'z'.repeat(500)))
  assert.match(auditSkillFamily(claude, shared).errors[0].message, /description must be <=380/)
})

test('retired Spec Kit names no longer bypass the metadata budget', (t) => {
  const { claude, write } = fixture(t)
  write(claude, 'speckit-plan', skill('speckit-plan', 'x'.repeat(500)))
  const retired = auditSkillFamily(claude)
  assert.equal(retired.vendorCount, 0)
  assert.equal(retired.errors.length, 1)
  assert.match(retired.errors[0].message, /description must be <=380/)
  write(claude, 'speckit-plan', skill('renamed-by-hand'))
  assert.deepEqual(auditSkillFamily(claude).errors.map((error) => error.message), [
    'frontmatter name must match folder (speckit-plan)',
  ])
  write(claude, 'metravel-feature-builder', skill('metravel-feature-builder', 'z'.repeat(500)))
  const messages = auditSkillFamily(claude).errors.map((error) => error.message)
  assert.equal(messages.length, 2)
  assert.ok(messages.some((message) => /description must be <=380/.test(message)))
})

test('missing family directories or SKILL.md are actionable failures', (t) => {
  const { shared } = fixture(t)
  assert.match(auditSkillFamily(path.join(shared, 'absent')).errors[0].message, /missing skill directory/)
  fs.mkdirSync(path.join(shared, 'empty-skill'))
  assert.deepEqual(auditSkillFamily(shared).errors, [{
    file: path.join(shared, 'empty-skill/SKILL.md'), message: 'missing SKILL.md',
  }])
})

const adapter = (name = 'example', description = 'Run assigned QA scenarios.', instructions = `Read canonical .claude/agents/${name}.md.`) =>
  `name = "${name}"\ndescription = ${JSON.stringify(description)}\ndeveloper_instructions = """\n${instructions}\n"""\n`

test('Codex adapters require matching name, bounded description and instructions', () => {
  assert.deepEqual(codexAgentMetadataErrors(adapter(), 'example'), [])
  assert.ok(codexAgentMetadataErrors(adapter('wrong'), 'example').includes('adapter name must match filename (example)'))
  assert.match(codexAgentMetadataErrors(adapter('example', '🧭'.repeat(381)), 'example')[0], /<=380.*found 381/)
  assert.deepEqual(codexAgentMetadataErrors(adapter('example', ' '), 'example'), ['missing quoted adapter description'])
  assert.ok(codexAgentMetadataErrors('name = "example"\n', 'example').includes('missing multiline developer_instructions'))
  for (const suffix of ['.bak', 'x', '/other']) {
    assert.equal(codexAgentMetadataErrors(adapter('example', 'Run QA.', `Read .claude/agents/example.md${suffix}`), 'example').length, 1)
  }
  for (const prefix of ['stale-copy/', 'unrelated']) {
    assert.equal(codexAgentMetadataErrors(adapter('example', 'Run QA.', `Read ${prefix}.claude/agents/example.md`), 'example').length, 1)
  }
  assert.deepEqual(codexAgentMetadataErrors(adapter('example', 'Run QA.', 'Read [role](./.claude/agents/example.md).'), 'example'), [])
  // A role-body example must not hide a missing/invalid metadata field.
  assert.ok(codexAgentMetadataErrors('developer_instructions = """\nname = "example"\ndescription = "Example"\n"""', 'example').includes('missing quoted adapter description'))
  assert.deepEqual(codexAgentMetadataErrors(adapter('example', 'Run QA.', 'Read .codex/skills/metravel-ios-tester/SKILL.md.'), 'example'), [
    'developer_instructions must delegate canonical .claude/agents/example.md',
  ])
  assert.deepEqual(codexAgentMetadataErrors(adapter('example', 'Run QA.', 'Read .claude/agents/other-role.md.'), 'example'), [
    'developer_instructions must delegate canonical .claude/agents/example.md',
  ])
})

test('Codex family checks every adapter and canonical targets without requiring mirrored bodies', (t) => {
  const { shared } = fixture(t)
  const root = path.dirname(path.dirname(shared))
  const family = path.join(root, '.codex/agents')
  const roles = path.join(root, '.claude/agents')
  fs.mkdirSync(family, { recursive: true })
  fs.mkdirSync(roles, { recursive: true })
  fs.writeFileSync(path.join(roles, 'example.md'), skill('example'))
  fs.writeFileSync(path.join(family, 'example.toml'), adapter('example', 'Run QA.', 'Read `.claude/agents/example.md`.'))
  assert.match(auditCodexAgentFamily(family, root).errors[0].message, /adapter description differs from \.claude\/agents\/example\.md/)
  fs.writeFileSync(path.join(family, 'example.toml'), adapter('example', 'Review project prompts.', 'Read `.claude/agents/example.md`.'))
  assert.deepEqual(auditCodexAgentFamily(family, root), { count: 1, errors: [] })
  fs.writeFileSync(path.join(family, 'example.toml'), adapter('example', 'Review project prompts.', 'Read `.claude/agents/example.md` and `.codex/skills/missing/SKILL.md`.'))
  assert.match(auditCodexAgentFamily(family, root).errors[0].message, /missing canonical instruction/)
  fs.writeFileSync(path.join(roles, 'extra.md'), skill('mismatched'))
  const missing = auditCodexAgentFamily(family, root).errors
  assert.ok(missing.some(({ message }) => /role name must match filename \(extra\)/.test(message)))
  assert.ok(missing.some(({ message }) => message === 'missing Codex adapter for extra.md'))
  fs.mkdirSync(path.join(roles, 'sub'))
  fs.writeFileSync(path.join(roles, 'sub/hidden.md'), skill('hidden'))
  fs.writeFileSync(path.join(roles, 'wrong.MD'), skill('wrong'))
  assert.equal(auditCodexAgentFamily(family, root).errors.filter(({ message }) => /regular top-level/.test(message)).length, 2)
  fs.writeFileSync(path.join(family, 'orphan.toml'), adapter('orphan'))
  assert.equal(auditCodexAgentFamily(family, root).count, 2)
  assert.ok(auditCodexAgentFamily(family, root).errors.some(({ message }) => /missing canonical role.*orphan/.test(message)))
  assert.match(auditCodexAgentFamily(path.join(family, 'absent'), root).errors[0].message, /missing Codex agent directory/)
})

test('description sync reports drift in check mode and rewrites only the adapter header', (t) => {
  const { shared } = fixture(t)
  const root = path.resolve(shared, '../..')
  const roles = path.join(root, '.claude/agents')
  const adapterFile = path.join(root, '.codex/agents/example.toml')
  fs.mkdirSync(roles, { recursive: true })
  fs.mkdirSync(path.dirname(adapterFile), { recursive: true })
  fs.writeFileSync(path.join(roles, 'example.md'), skill('example', "'Costs $& and \"quotes\".'"))
  const body = 'developer_instructions = """\nRead `.claude/agents/example.md`.\ndescription = "sample"\n"""\n'
  const stale = `name = "example"\ndescription = "Old."\n${body}`
  fs.writeFileSync(adapterFile, stale)
  assert.deepEqual(syncDescriptions(root, { check: true }), ['example'])
  assert.equal(fs.readFileSync(adapterFile, 'utf8'), stale)
  assert.deepEqual(syncDescriptions(root), ['example'])
  assert.equal(fs.readFileSync(adapterFile, 'utf8'), `name = "example"\ndescription = "Costs $& and \\"quotes\\"."\n${body}`)
  assert.deepEqual(syncDescriptions(root, { check: true }), [])
  assert.deepEqual(auditCodexAgentFamily(path.dirname(adapterFile), root).errors, [])
})
