// Гвард идентичностей коммитов (#3858).
//
// GitHub приписывает коммит аккаунту по почте автора, коммиттера и строк
// `Co-authored-by`. 08.12.2026 облачный агент подписывал коммиты адресом
// `dot@users.noreply.github.com`, squash-merge перенёс его в трейлеры main, и
// посторонний реальный человек (логин `dot`) попал в Contributors. Гвард
// пропускает только адреса из `scripts/commit-identity-allowlist.json`.
//
//   node scripts/guard-commit-identities.js --base <sha> --head <sha>
//
// Пустой или нулевой base (новая ветка в push-событии) — проверяется только head.
const fs = require('fs')
const path = require('path')
const { spawnSync } = require('child_process')

const DEFAULT_ALLOWLIST = path.join(__dirname, 'commit-identity-allowlist.json')
const NOREPLY_SUFFIX = '@users.noreply.github.com'
const CO_AUTHOR_LINE = /^\s*co-authored-by:(.*)$/i
const NAME_EMAIL = /^\s*(.*?)\s*<([^<>\s]+)>\s*$/

const parseArgs = (argv, env = process.env) => {
  const out = {
    base: String(env.BASE_SHA || '').trim(),
    head: String(env.HEAD_SHA || '').trim(),
    allowlist: DEFAULT_ALLOWLIST,
  }
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i]
    const value = argv[i + 1]
    if (value === undefined) continue
    if (token === '--base') out.base = String(value).trim()
    else if (token === '--head') out.head = String(value).trim()
    else if (token === '--allowlist') out.allowlist = path.resolve(String(value).trim())
    else continue
    i += 1
  }
  return out
}

const loadAllowlist = (file) => {
  const raw = JSON.parse(fs.readFileSync(file, 'utf8'))
  const emails = new Set((raw.emails || []).map((email) => String(email).trim().toLowerCase()))
  const domains = (raw.domains || []).map((domain) => String(domain).trim().toLowerCase().replace(/^@/, ''))
  if (!emails.size && !domains.length) throw new Error(`allowlist ${file} is empty`)
  return { emails, domains }
}

const isAllowedEmail = (email, allowlist) => {
  const normalized = String(email || '').trim().toLowerCase()
  if (!normalized) return false
  if (allowlist.emails.has(normalized)) return true
  const at = normalized.lastIndexOf('@')
  return at > 0 && allowlist.domains.includes(normalized.slice(at + 1))
}

// `12345+login@users.noreply.github.com` и `login@users.noreply.github.com`.
const githubLoginOf = (email) => {
  const normalized = String(email || '').trim().toLowerCase()
  if (!normalized.endsWith(NOREPLY_SUFFIX)) return null
  const local = normalized.slice(0, -NOREPLY_SUFFIX.length)
  return local.includes('+') ? local.slice(local.indexOf('+') + 1) : local
}

const coAuthorsOf = (message) => {
  const result = []
  for (const line of String(message || '').split('\n')) {
    const trailer = CO_AUTHOR_LINE.exec(line)
    if (!trailer) continue
    const identity = NAME_EMAIL.exec(trailer[1])
    result.push(identity ? { name: identity[1], email: identity[2] } : { name: trailer[1].trim(), email: '' })
  }
  return result
}

const findViolations = (commits, allowlist) => {
  const violations = []
  for (const commit of commits) {
    const identities = [
      { role: 'author', name: commit.authorName, email: commit.authorEmail },
      { role: 'committer', name: commit.committerName, email: commit.committerEmail },
      ...coAuthorsOf(commit.message).map((identity) => ({ role: 'co-author', ...identity })),
    ]
    for (const identity of identities) {
      if (isAllowedEmail(identity.email, allowlist)) continue
      violations.push({ sha: commit.sha, ...identity, githubLogin: githubLoginOf(identity.email) })
    }
  }
  return violations
}

const runGit = (args, cwd) => {
  const result = spawnSync('git', args, { cwd, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
  if (result.status !== 0) {
    throw new Error(`git ${args.join(' ')} failed: ${String(result.stderr || result.stdout || '').trim()}`)
  }
  return String(result.stdout || '')
}

const isZeroSha = (sha) => !sha || /^0+$/.test(sha)

const hasCommit = (rev, cwd) =>
  spawnSync('git', ['cat-file', '-e', `${rev}^{commit}`], { cwd, stdio: 'ignore' }).status === 0

// После force-push старый base недостижим ни из одной ветки, и checkout с
// fetch-depth 0 его не скачивает; GitHub отдаёт такой коммит по SHA.
const ensureBaseCommit = (base, cwd) => {
  if (hasCommit(base, cwd)) return
  spawnSync('git', ['fetch', '--no-tags', '--quiet', 'origin', base], { cwd, stdio: 'ignore' })
  if (!hasCommit(base, cwd)) {
    throw new Error(`base commit ${base} is not available locally and could not be fetched from origin`)
  }
}

const readCommits = ({ base, head }, cwd = process.cwd()) => {
  if (!head) throw new Error('head commit is required (--head or HEAD_SHA)')
  // Нулевой head — удаление ветки: новых коммитов нет.
  if (isZeroSha(head)) return []
  if (!isZeroSha(base)) ensureBaseCommit(base, cwd)
  const range = isZeroSha(base) ? ['-n', '1', head] : [`${base}..${head}`]
  const output = runGit(['log', '-z', '--format=%H%x1f%an%x1f%ae%x1f%cn%x1f%ce%x1f%B', ...range, '--'], cwd)
  return output.split('\0').filter((record) => record.trim()).map((record) => {
    const [sha, authorName, authorEmail, committerName, committerEmail, ...message] = record.split('\x1f')
    return {
      sha: sha.trim(),
      authorName,
      authorEmail,
      committerName,
      committerEmail,
      message: message.join('\x1f'),
    }
  })
}

const formatViolation = (violation) => {
  const who = `${violation.name || '(без имени)'} <${violation.email || 'адрес не разобран'}>`
  const hint = violation.githubLogin
    ? ` — GitHub припишет коммит аккаунту «${violation.githubLogin}»`
    : ''
  return `  ${violation.sha.slice(0, 9)} ${violation.role}: ${who}${hint}`
}

const main = () => {
  try {
    const args = parseArgs(process.argv.slice(2))
    const commits = readCommits(args)
    const violations = findViolations(commits, loadAllowlist(args.allowlist))
    if (!violations.length) {
      console.log(`guard-commit-identities: OK, коммитов проверено: ${commits.length}`)
      return
    }
    console.error(`guard-commit-identities: чужие адреса в ${violations.length} подписях (коммитов: ${commits.length}):`)
    for (const violation of violations) console.error(formatViolation(violation))
    console.error('Переподпишите коммиты своим адресом (git commit --amend --reset-author / rebase) и уберите чужие строки Co-authored-by.')
    console.error(`Свой новый адрес добавляется в ${path.relative(process.cwd(), args.allowlist) || args.allowlist}.`)
    process.exitCode = 1
  } catch (error) {
    console.error(`guard-commit-identities: failed: ${String(error.message || error)}`)
    process.exitCode = 2
  }
}

if (require.main === module) {
  main()
}

module.exports = {
  parseArgs,
  loadAllowlist,
  isAllowedEmail,
  githubLoginOf,
  coAuthorsOf,
  findViolations,
  readCommits,
}
