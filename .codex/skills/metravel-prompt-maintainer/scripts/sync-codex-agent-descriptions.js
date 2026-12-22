#!/usr/bin/env node
/* global require, module, __dirname, process */

// Copies the `description` of every `.claude/agents/<name>.md` into the header of
// its Codex adapter `.codex/agents/<name>.toml`. The role is the source; the adapter
// description is what Codex routes by, so it must not be edited by hand.
//
//   node .codex/skills/metravel-prompt-maintainer/scripts/sync-codex-agent-descriptions.js
//   node .codex/skills/metravel-prompt-maintainer/scripts/sync-codex-agent-descriptions.js --check

const fs = require('node:fs')
const path = require('node:path')
const { claudeAgentMetadata, tomlAgentHeader, tomlHeaderScalar } = require('./skill-catalog-validation')

const syncDescriptions = (repoRoot, { check = false } = {}) => {
  const rolesRoot = path.join(repoRoot, '.claude', 'agents')
  const adaptersRoot = path.join(repoRoot, '.codex', 'agents')
  const changed = []
  for (const filename of fs.readdirSync(rolesRoot).filter((name) => name.endsWith('.md')).sort()) {
    const name = path.basename(filename, '.md')
    const adapterFile = path.join(adaptersRoot, `${name}.toml`)
    if (!fs.existsSync(adapterFile)) continue
    const { description } = claudeAgentMetadata(fs.readFileSync(path.join(rolesRoot, filename), 'utf8'), name)
    if (!description) continue
    const source = fs.readFileSync(adapterFile, 'utf8')
    const header = tomlAgentHeader(source)
    if (tomlHeaderScalar(header, 'description').trim() === description.trim()) continue
    changed.push(name)
    if (check) continue
    const line = `description = ${JSON.stringify(description.trim())}`
    const nextHeader = /^description\s*=.*$/m.test(header)
      ? header.replace(/^description\s*=.*$/m, () => line)
      : `${header.replace(/\n*$/, '\n')}${line}\n`
    fs.writeFileSync(adapterFile, nextHeader + source.slice(header.length))
  }
  return changed
}

if (require.main === module) {
  const check = process.argv.includes('--check')
  const changed = syncDescriptions(path.resolve(__dirname, '../../../..'), { check })
  if (check && changed.length) {
    console.error(`codex-agent-descriptions: ${changed.length} adapter(s) differ from the role: ${changed.join(', ')}`)
    process.exit(1)
  }
  console.info(`codex-agent-descriptions: ${check ? 'in sync' : `updated ${changed.length}`}`)
}

module.exports = { syncDescriptions }
