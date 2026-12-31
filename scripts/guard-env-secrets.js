#!/usr/bin/env node

const { execFileSync } = require('node:child_process')
const { createHash } = require('node:crypto')
const fs = require('node:fs')
const path = require('node:path')

const ALLOWED_ENV_PLACEHOLDER = /(^|\/)\.env(?:\.[^/]+)?\.example$/
const CONFIG_FILE_PATTERN = /(?:^|\/)(?:\.env[^/]*|[^/]+\.(?:json|ya?ml|toml|ini|conf|properties))$/i
const SENSITIVE_KEY_PATTERN = /(?:^|_)(?:API_?SECRET|CLIENT_?SECRET|SECRET|TOKEN|PASSWORD|PRIVATE_?KEY|API_?KEY)$/i
const SAFE_VALUE_PATTERNS = [
  /^$/,
  /^<[^>]+>$/,
  /^(?:your|example|placeholder|replace[_-]?me|test)[_-]/i,
  /^\*+$/,
  /^\$\{.+\}$/,
  /^\$\{\{\s*secrets\..+\}\}$/,
]

// ── Ключ, вписанный литералом в отслеживаемый файл (#3211) ──────────────────
// Правила выше смотрят на ИМЯ: путь `.env*` и присваивание `SECRET_KEY=…` в
// конфиге. `const TOKEN = '<40 hex>'` в `scripts/*.js` под них не попадал и
// пролежал в публичном репозитории с февраля по ноябрь 2026. Здесь проверяется
// ФОРМАТ значения, в любом текстовом файле; само значение в отчёт не попадает
// никогда — только файл, строка и причина.
const BINARY_FILE_PATTERN =
  /\.(?:png|jpe?g|webp|gif|ico|icns|heic|avif|pdf|ttf|otf|woff2?|mp[34]|mov|webm|zip|gz|tgz|jar|keystore|jks|p8|p12|aab|apk|ipa|bin|wasm)$/i
// 40 шестнадцатеричных знаков — формат ключа DRF, но и git-объекта. В прозе и
// разметке интерфейса это ссылки на коммиты и идентификаторы связей, поэтому
// голый литерал там не проверяется; заголовок `Token <ключ>` — проверяется везде.
const HEX_LITERAL_EXEMPT_PATTERN = /\.(?:mdx?|storyboard|xib)$/i
const HEX_KEY_LITERAL = /(['"`])[0-9a-fA-F]{40}\1/g
// Литерал, привязанный к имени git-объекта или контрольной суммы, ключом не
// считается: `const SHA = '…'`, `commit: '…'`, `baseSha`. Сравниваются целые
// слова имени, поэтому `shareToken` исключением не становится.
const NON_KEY_NAME_WORDS = new Set([
  'sha', 'sha1', 'commit', 'revision', 'rev', 'blob', 'tree', 'oid', 'hash', 'digest', 'checksum', 'fingerprint',
])
const KEY_FORMATS = [
  { reason: 'authorization header with a literal 40-hex key', pattern: /\b(?:Token|Bearer)\s+[0-9a-fA-F]{40}(?![0-9A-Za-z_])/ },
  { reason: 'GitHub token literal', pattern: /\b(?:gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{50,})/ },
  { reason: 'Slack token literal', pattern: /\bxox[abprs]-[A-Za-z0-9-]{20,}/ },
  { reason: 'Stripe live key literal', pattern: /\b[sr]k_live_[A-Za-z0-9]{20,}/ },
  { reason: 'Telegram bot token literal', pattern: /(?<![0-9A-Za-z_])\d{8,10}:AA[A-Za-z0-9_-]{33}(?![0-9A-Za-z_-])/ },
  // #3305: идентификатор ключа доступа AWS (`AKIA…` — постоянный, `ASIA…` —
  // временный). Сам по себе не секрет, но в presigned-ссылке, скопированной в
  // тест, называет настоящий ключ аккаунта. Примеры из документации AWS
  // оканчиваются на `EXAMPLE` (`AKIAIOSFODNN7EXAMPLE`) и пропускаются — ими и
  // пишутся фикстуры.
  { reason: 'AWS access key id literal', pattern: /(?<![A-Z0-9])(?:AKIA|ASIA)(?![A-Z0-9]{9}EXAMPLE(?![A-Z0-9]))[A-Z0-9]{16}(?![A-Z0-9])/ },
  // С телом ключа: одна строка-заголовок встречается в детекторах и шаблонах.
  { reason: 'private key block', pattern: /-----BEGIN (?:[A-Z]+ )*PRIVATE KEY-----(?:\\r|\\n|\s)*[A-Za-z0-9+/]{32,}/ },
]
// Дешёвый отсев: построчный разбор нужен единицам файлов из тысяч.
const KEY_FORMAT_HINT = /[0-9a-fA-F]{40}|gh[pousr]_|github_pat_|xox[abprs]-|[sr]k_live_|:AA[A-Za-z0-9_-]{33}|PRIVATE KEY-----|A[KS]IA[A-Z0-9]{16}/

const normalizePath = (filePath) => filePath.split(path.sep).join('/')

const nameWords = (text) =>
  String(text).replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase().split(/[^a-z0-9]+/)

const scanKeyLiterals = (content, { hexLiterals = true } = {}, reviewedGitPositions = new Set()) => {
  const text = String(content ?? '')
  if (!KEY_FORMAT_HINT.test(text)) return []
  const found = []
  const lines = text.split(/\r?\n/)
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index]
    for (const { reason, pattern } of KEY_FORMATS) {
      if (pattern.test(line)) found.push({ line: index + 1, reason })
    }
    if (!hexLiterals) continue
    for (const match of line.matchAll(HEX_KEY_LITERAL)) {
      if (reviewedGitPositions.has(`${index}:${match.index}`)) continue
      if (nameWords(line.slice(0, match.index)).some((word) => NON_KEY_NAME_WORDS.has(word))) continue
      found.push({ line: index + 1, reason: '40-hex key literal' })
    }
  }
  return found
}

// Keep the public literal scanner context-free. Only the exact tracked V29
// recovery JSON below can classify its three structurally identified Git IDs;
// other callers cannot supply match exclusions.
const findKeyLiterals = (content, { hexLiterals = true } = {}) => scanKeyLiterals(content, { hexLiterals })

const V29_TRANSITION_PATH = 'config/reviewed-numeric-dependency-transition.json'
const V29_SHA = '2cc5b84b987c8bb096632f760e71d3ac347fb1f4'
const FORWARD_PARENT_SHA = '8291247a5908cd55c71e8fa850a87eb4d61ab4f2'
const SECOND_FORWARD_PARENT_SHA = 'aeabb62fb9762d4a8e19320dafbeb3f0da1e953f'
const THIRD_FORWARD_PARENT_SHA = '1fed147c347b23a3a049fc2cab7b25271ee42e80'
const FOURTH_FORWARD_PARENT_SHA = '176842cde5d4c2b155d5e397784b77a7b4a8d3d6'
const FIFTH_FORWARD_PARENT_SHA = '021f7adbd1915ad25ee76d3f92ab629258081cdb'
const SIXTH_FORWARD_PARENT_SHA = 'ba02692e8d73b5b6591da33cba06bb58845979a8'
const C67_SHA = '5e7fcb263c461075d479f4512ea3ac73ec6cae9e'
const C65_SHA = '04b3c87ba00e3a0d1d704e71e6a2afbe2e25fae1'
const V29_HISTORICAL_REFERENCE = '7d044735034360eacc0f9839a2f58354155c8b55ac14caaa006500042deb9373'
const V29_HASH_FIELDS = ['reference_sha256', 'prior_transition_sha256', 'old_lock_sha256', 'new_lock_sha256',
  'audit_policy_sha256', 'historical_native_sha256', 'historical_off_sha256', 'historical_ci_sha256',
  'historical_ci_job_sha256', 'historical_raw_audit_red_sha256']
const V29_DEPENDENCY_HASH_FIELDS = ['old_lock_sha256', 'intermediate_lock_sha256', 'new_lock_sha256',
  'old_integrity_sha256', 'intermediate_integrity_sha256', 'new_integrity_sha256',
  'old_context_toolchain', 'intermediate_context_toolchain', 'new_context_toolchain',
  'old_report_toolchain', 'intermediate_report_toolchain', 'new_report_toolchain',
  'old_growth_sha256', 'intermediate_growth_sha256', 'new_growth_sha256']
const V29_EVIDENCE_HASH_FIELDS = ['object_closure', 'raw_retained_before', 'raw_retained_after', 'raw_final_before',
  'raw_final_after', 'env_archive_before', 'env_archive_after', 'owner_lease', 'historical_transfer',
  'install_log', 'install_exit', 'audit_log', 'audit_exit', 'audit_raw', 'manifest_lock', 'install_lifecycle',
  'registry_before', 'registry_after', 'backend_tracking', 'generated_cache', 'new_moderate_adjudication',
  'fresh_owner', 'independent_review']
const hasExactKeys = (value, names) => value !== null && typeof value === 'object' && !Array.isArray(value)
  && JSON.stringify(Object.keys(value).sort()) === JSON.stringify([...names].sort())
const isHex = (value, length) => typeof value === 'string' && value.length === length && /^[0-9a-f]+$/.test(value)
const hashFields = (value, names) => names.every((name) => isHex(value[name], 64))

// Read immutable local commit objects only, not a shallow ancestry guess or
// caller-supplied ID. Recompute the Git object hash and check direct parents.
// A missing/malformed object or replacement silently denies classification.
const verifiedCommitParents = (root, sha) => {
  const raw = execFileSync('git', ['--no-replace-objects', 'cat-file', 'commit', sha], {
    cwd: root, env: { ...process.env, GIT_NO_REPLACE_OBJECTS: '1', GIT_NO_LAZY_FETCH: '1', GIT_TERMINAL_PROMPT: '0' },
    maxBuffer: 1024 * 1024, timeout: 5000, stdio: ['ignore', 'pipe', 'ignore'],
  })
  const actual = createHash('sha1').update(`commit ${raw.length}\0`).update(raw).digest('hex')
  const boundary = raw.indexOf('\n\n')
  if (actual !== sha || boundary <= 0) throw new Error('Unverified reviewed Git object')
  const header = raw.subarray(0, boundary).toString('utf8').split('\n')
  if (!/^tree [0-9a-f]{40}$/.test(header[0])) throw new Error('Unverified reviewed Git object header')
  const parents = header.filter((line) => line.startsWith('parent ')).map((line) => line.slice(7))
  if (!parents.every((parent) => isHex(parent, 40))) throw new Error('Unverified reviewed Git object parent')
  return parents
}

const reviewedV29GitPositions = (root, relativePath, absolutePath, text) => {
  const none = new Set()
  if (relativePath !== V29_TRANSITION_PATH) return none
  try {
    const stat = fs.lstatSync(absolutePath)
    if (!stat.isFile() || stat.isSymbolicLink() || fs.realpathSync(absolutePath) !== absolutePath) return none
    const record = JSON.parse(text)
    // The writer's canonical pretty JSON gives unique raw coordinates for
    // exact parsed top-level fields; reject duplicate keys, alternative
    // encodings and ambiguous layout rather than suppressing a whole line.
    if (JSON.stringify(record, null, 2) + '\n' !== text || ![V29_SHA, FORWARD_PARENT_SHA, SECOND_FORWARD_PARENT_SHA, THIRD_FORWARD_PARENT_SHA, FOURTH_FORWARD_PARENT_SHA, FIFTH_FORWARD_PARENT_SHA, SIXTH_FORWARD_PARENT_SHA].includes(record.previous_main)
      || record.reference_sha256 !== V29_HISTORICAL_REFERENCE) return none
    const sixth = record.previous_main === SIXTH_FORWARD_PARENT_SHA
    const fifth = sixth || record.previous_main === FIFTH_FORWARD_PARENT_SHA
    const fourth = fifth || record.previous_main === FOURTH_FORWARD_PARENT_SHA
    const third = fourth || record.previous_main === THIRD_FORWARD_PARENT_SHA
    const second = third || record.previous_main === SECOND_FORWARD_PARENT_SHA
    const forward = second || record.previous_main === FORWARD_PARENT_SHA
    const expectedHistory = sixth ? [SIXTH_FORWARD_PARENT_SHA, FIFTH_FORWARD_PARENT_SHA, FOURTH_FORWARD_PARENT_SHA, THIRD_FORWARD_PARENT_SHA, SECOND_FORWARD_PARENT_SHA, FORWARD_PARENT_SHA, V29_SHA, C67_SHA] : fifth ? [FIFTH_FORWARD_PARENT_SHA, FOURTH_FORWARD_PARENT_SHA, THIRD_FORWARD_PARENT_SHA, SECOND_FORWARD_PARENT_SHA, FORWARD_PARENT_SHA, V29_SHA, C67_SHA] : fourth ? [FOURTH_FORWARD_PARENT_SHA, THIRD_FORWARD_PARENT_SHA, SECOND_FORWARD_PARENT_SHA, FORWARD_PARENT_SHA, V29_SHA, C67_SHA] : third ? [THIRD_FORWARD_PARENT_SHA, SECOND_FORWARD_PARENT_SHA, FORWARD_PARENT_SHA, V29_SHA, C67_SHA] : second ? [SECOND_FORWARD_PARENT_SHA, FORWARD_PARENT_SHA, V29_SHA, C67_SHA] : forward ? [FORWARD_PARENT_SHA, V29_SHA, C67_SHA] : [V29_SHA, C67_SHA]
    const expectedEvidence = [...V29_EVIDENCE_HASH_FIELDS, ...(forward ? ['predecessor_publication_failure'] : []), ...(second ? ['second_predecessor_publication_failure'] : []), ...(third ? ['third_predecessor_publication_failure'] : []), ...(fourth ? ['fourth_predecessor_publication_failure'] : []), ...(fifth ? ['fifth_predecessor_publication_failure'] : []), ...(sixth ? ['sixth_predecessor_publication_failure'] : [])]
    const placeholder = record.schema === 'reviewed-v29-successor-proof-base-placeholder-v1'
    if (placeholder) {
      if (!hasExactKeys(record, ['schema', 'status', 'previous_main', 'reference_sha256'])
        || record.status !== 'HOLD_OBSERVATION_BASE_ONLY') return none
    } else if (record.schema !== (sixth ? 'reviewed-numeric-dependency-transition-c67-v29-forward-sixth-ba026-v7' : fifth ? 'reviewed-numeric-dependency-transition-c67-v29-forward-fifth-021f7-v6' : fourth ? 'reviewed-numeric-dependency-transition-c67-v29-forward-fourth-176842-v5' : third ? 'reviewed-numeric-dependency-transition-c67-v29-forward-third-1fed-v4' : second ? 'reviewed-numeric-dependency-transition-c67-v29-forward-second-aeabb-v3' : forward ? 'reviewed-numeric-dependency-transition-c67-v29-forward-829-v2' : 'reviewed-numeric-dependency-transition-c67-v29-continuation-v1')
      || !hasExactKeys(record, ['schema', 'task', 'base_sha', 'previous_main', 'history', 'proof_base_sha', 'proof_base_tree',
        'dependency', 'evidence', ...V29_HASH_FIELDS])
      || record.task !== 5539 || record.base_sha !== C65_SHA
      || !isHex(record.proof_base_sha, 40) || !isHex(record.proof_base_tree, 40)
      || !hashFields(record, V29_HASH_FIELDS) || JSON.stringify(record.history) !== JSON.stringify(expectedHistory)
      || !hasExactKeys(record.dependency, ['base_sha', 'intermediate_sha', ...V29_DEPENDENCY_HASH_FIELDS])
      || record.dependency.base_sha !== C65_SHA || record.dependency.intermediate_sha !== V29_SHA
      || !hashFields(record.dependency, V29_DEPENDENCY_HASH_FIELDS)
      || !hasExactKeys(record.evidence, expectedEvidence) || !hashFields(record.evidence, expectedEvidence)) return none
    // A real, exact, single-parent V29 -> C67 -> C65 chain; even the prior
    // HOLD placeholder must be pinned to the same actual repository history.
    if (JSON.stringify(verifiedCommitParents(root, V29_SHA)) !== JSON.stringify([C67_SHA])
      || JSON.stringify(verifiedCommitParents(root, C67_SHA)) !== JSON.stringify([C65_SHA])) return none
    verifiedCommitParents(root, C65_SHA)
    if (forward && JSON.stringify(verifiedCommitParents(root, FORWARD_PARENT_SHA)) !== JSON.stringify([V29_SHA])) return none
    if (second && JSON.stringify(verifiedCommitParents(root, SECOND_FORWARD_PARENT_SHA)) !== JSON.stringify([FORWARD_PARENT_SHA])) return none
    if (third && JSON.stringify(verifiedCommitParents(root, THIRD_FORWARD_PARENT_SHA)) !== JSON.stringify([SECOND_FORWARD_PARENT_SHA])) return none
    if (fourth && JSON.stringify(verifiedCommitParents(root, FOURTH_FORWARD_PARENT_SHA)) !== JSON.stringify([THIRD_FORWARD_PARENT_SHA])) return none
    if (fifth && JSON.stringify(verifiedCommitParents(root, FIFTH_FORWARD_PARENT_SHA)) !== JSON.stringify([FOURTH_FORWARD_PARENT_SHA])) return none
    if (sixth && JSON.stringify(verifiedCommitParents(root, SIXTH_FORWARD_PARENT_SHA)) !== JSON.stringify([FIFTH_FORWARD_PARENT_SHA])) return none
    const lines = text.split('\n')
    const uniqueLine = (expected) => {
      const indices = lines.flatMap((line, index) => line === expected ? [index] : [])
      if (indices.length !== 1) throw new Error('Ambiguous reviewed Git identity location')
      return indices[0]
    }
    const position = (index, sha) => `${index}:${lines[index].indexOf(`"${sha}"`)}`
    const previous = uniqueLine(`  "previous_main": "${record.previous_main}",`)
    const positions = new Set([position(previous, record.previous_main)])
    if (!placeholder) {
      const history = uniqueLine('  "history": [')
      const ids = expectedHistory
      for (let i = 0; i < ids.length; i++) {
        if (lines[history + 1 + i] !== `    "${ids[i]}"${i + 1 < ids.length ? ',' : ''}`) return none
        positions.add(position(history + 1 + i, ids[i]))
      }
      if (lines[history + 1 + ids.length] !== '  ],') return none
    }
    return positions
  } catch { return none }
}

const isAllowedEnvPlaceholder = (filePath) => ALLOWED_ENV_PLACEHOLDER.test(normalizePath(filePath))

const isForbiddenSecretPath = (filePath) => {
  const normalized = normalizePath(filePath)
  const basename = path.posix.basename(normalized)
  return normalized.startsWith('.secrets/') || (basename.startsWith('.env') && !isAllowedEnvPlaceholder(normalized))
}

const isSafeConfiguredValue = (value) => {
  const normalized = String(value ?? '')
    .trim()
    .replace(/^['"]|['"],?$/g, '')
    .trim()
  return SAFE_VALUE_PATTERNS.some((pattern) => pattern.test(normalized))
}

const findSensitiveAssignments = (content) => {
  const keys = new Set()
  for (const line of String(content ?? '').split(/\r?\n/)) {
    const match = line.match(/^\s*["']?([A-Z][A-Z0-9_]*)["']?\s*[:=]\s*(.*?)\s*,?\s*$/)
    if (!match || !SENSITIVE_KEY_PATTERN.test(match[1]) || isSafeConfiguredValue(match[2])) continue
    keys.add(match[1])
  }
  return [...keys]
}

// Индекс плюс неигнорируемый untracked-срез: ключ в новом файле должен краснеть
// до `git add`, а не после коммита (тот же приём, что у guard корня репозитория).
const readTrackedFiles = (root) => [
  ...new Set(
    execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], {
      cwd: root,
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
    })
      .split('\0')
      .filter(Boolean),
  ),
]

const scanFiles = (root, filePaths) => {
  const violations = []
  for (const requestedPath of filePaths) {
    const absolutePath = path.resolve(root, requestedPath)
    const relativePath = normalizePath(path.relative(root, absolutePath))

    // A tracked deletion is a valid pre-commit cleanup state. Reintroduced
    // files exist again and are rejected below.
    if (!fs.existsSync(absolutePath)) continue

    if (isForbiddenSecretPath(relativePath)) {
      violations.push({ file: relativePath, reason: 'forbidden env/secret path' })
    }

    if (BINARY_FILE_PATTERN.test(relativePath)) continue
    const stat = fs.statSync(absolutePath)
    if (!stat.isFile() || stat.size > 1024 * 1024) continue
    const content = fs.readFileSync(absolutePath, 'utf8')

    const reviewedGitPositions = reviewedV29GitPositions(root, relativePath, absolutePath, content)
    for (const { line, reason } of scanKeyLiterals(content, { hexLiterals: !HEX_LITERAL_EXEMPT_PATTERN.test(relativePath) }, reviewedGitPositions)) {
      violations.push({ file: relativePath, line, reason })
    }

    if (!CONFIG_FILE_PATTERN.test(relativePath)) continue
    for (const key of findSensitiveAssignments(content)) {
      violations.push({ file: relativePath, key, reason: 'literal sensitive assignment' })
    }
  }
  return violations
}

const parseArgs = (argv) => {
  const scanFilesArgs = []
  for (let index = 0; index < argv.length; index += 1) {
    if (argv[index] === '--scan-file' && argv[index + 1]) {
      scanFilesArgs.push(argv[index + 1])
      index += 1
    }
  }
  return { scanFilesArgs }
}

const run = ({ root = process.cwd(), filePaths } = {}) => {
  const requestedFiles = filePaths ?? readTrackedFiles(root)
  const violations = scanFiles(root, requestedFiles)

  if (violations.length === 0) {
    process.stdout.write('Environment/secret guard passed.\n')
    return 0
  }

  process.stderr.write(`Environment/secret guard found ${violations.length} violation(s):\n`)
  for (const violation of violations) {
    const keySuffix = violation.key ? ` key=${violation.key}` : ''
    const lineSuffix = violation.line ? `:${violation.line}` : ''
    process.stderr.write(`- ${violation.file}${lineSuffix}${keySuffix}: ${violation.reason}\n`)
  }
  return 1
}

if (require.main === module) {
  const { scanFilesArgs } = parseArgs(process.argv.slice(2))
  process.exitCode = run({ filePaths: scanFilesArgs.length > 0 ? scanFilesArgs : undefined })
}

module.exports = {
  findKeyLiterals,
  findSensitiveAssignments,
  isAllowedEnvPlaceholder,
  isForbiddenSecretPath,
  run,
  scanFiles,
}
