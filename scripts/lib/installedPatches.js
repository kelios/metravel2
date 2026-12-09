const fs = require('node:fs')
const path = require('node:path')
const { execFileSync, execSync, spawnSync } = require('node:child_process')

// Hooks can export the index and Git directory of a different checkout.
const gitEnv = () => Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('GIT_')))

const readManifest = (dir) => JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8'))

function lockedVersions(root, details, lock) {
  const { name, packageNames } = details
  const parent = path.join(root, ...packageNames.slice(0, -1).flatMap((ancestor) => ['node_modules', ancestor]))
  const manifest = readManifest(parent)
  const spec = manifest.dependencies?.[name] ?? manifest.optionalDependencies?.[name] ?? manifest.devDependencies?.[name]
  if (spec) return lock[`${name}@${spec}`] ? [lock[`${name}@${spec}`].version] : []

  const versions = [...new Set(Object.entries(lock).filter(([key]) => key.startsWith(`${name}@`)).map(([, entry]) => entry.version))]
  if (versions.length <= 1 || details.isNested) return versions

  // Yarn v1 computes the hoisted tree from the target manifests and lockfile.
  // For example, two versions of tr46 are locked, but only one belongs at root.
  const output = execSync('yarn list --offline --json --depth=0 --production=false', {
    cwd: root, encoding: 'utf8', stdio: 'pipe', env: { ...process.env, COREPACK_ENABLE_AUTO_PIN: '0', COREPACK_ENABLE_NETWORK: '0' },
  })
  const tree = output.trim().split('\n').map((line) => JSON.parse(line)).find((line) => line.type === 'tree')
  const entry = tree?.data.trees.find((pkg) => pkg.name.startsWith(`${name}@`))
  return entry ? [entry.name.slice(name.length + 1)] : []
}

function checkPatch(root, file, details, lock) {
  const { version } = details
  const manifest = readManifest(path.join(root, details.path))
  // patch-package accepts compatible upgrades. Two tracked patch basenames predate
  // their locked versions, so check the installed version against the target lock.
  const locked = lockedVersions(root, details, lock)
  if (!locked.includes(manifest.version)) {
    return `установлена версия ${manifest.version}, в yarn.lock — ${locked.join(', ') || 'пакет отсутствует'}, версия в имени патча — ${version}`
  }

  // From a git subdirectory 'git apply' silently skips paths outside its prefix.
  // Start at the physical node_modules (deploy symlinks it), prevent repository
  // discovery above it, and strip a/node_modules/ from the patch paths.
  const cwd = fs.realpathSync(path.join(root, 'node_modules'))
  const check = spawnSync('git', ['-c', 'apply.ignoreWhitespace=no', 'apply', '--reverse', '--check', '--verbose', '-p2', path.join(root, file)], {
    cwd, encoding: 'utf8', env: { ...gitEnv(), GIT_CEILING_DIRECTORIES: path.dirname(cwd), LC_ALL: 'C' },
  })
  if (check.error) throw check.error
  if (check.status !== 0 || !/^Checking patch /m.test(check.stderr) || /^(Skipped patch |warning:)/m.test(check.stderr)) {
    return `содержимое установленного пакета ${manifest.version} расходится с патчем для ${version}`
  }
  return null
}

function findUnappliedPatches(projectRoot = process.cwd()) {
  const root = path.resolve(projectRoot)
  const files = execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard', '--', 'patches/*.patch'], {
    cwd: root, encoding: 'utf8', env: gitEnv(),
  }).split('\0').filter(Boolean)
  if (!files.length) return []

  // Load dependencies only when patches exist, so old revisions without patches
  // need neither the new checker nor its dependencies in their working tree.
  const { getPackageDetailsFromPatchFilename } = require('patch-package/dist/PackageDetails')
  const lock = require('@yarnpkg/lockfile').parse(fs.readFileSync(path.join(root, 'yarn.lock'), 'utf8'))
  if (lock.type !== 'success') throw new Error('не удалось разобрать yarn.lock')
  const failures = []
  for (const file of files) {
    const details = getPackageDetailsFromPatchFilename(path.basename(file))
    let reason
    try {
      reason = details ? checkPatch(root, file, details, lock.object) : 'нераспознанное имя файла патча'
    } catch (error) {
      reason = `не удалось прочитать пакет или патч (${error.message})`
    }
    if (reason) failures.push({ file, name: details?.name || file, reason })
  }
  return failures
}

const shellQuote = (value) => "'" + value.replaceAll("'", "'\\''") + "'"

function verifyInstalledPatches(root = process.cwd(), owner = root, revision) {
  try {
    const failures = findUnappliedPatches(root)
    if (!failures.length) return true
    for (const { file, name, reason } of failures) console.error(`❌ ${name} (${file}) — ${reason}`)
  } catch (error) {
    console.error(`❌ Не удалось проверить патчи зависимостей: ${error.message}`)
  }
  console.error(`Восстановление зависимостей в постоянном чекауте ${owner}${revision ? ' с yarn.lock и patches/ ревизии ' + revision : ''}. Предыдущая установка сохранится в .codex-temp:`)
  // A deploy worktree is removed on exit. Recreate its source revision and
  // point it at the permanent modules directory for the install/postinstall.
  const commands = [
    `cd ${shellQuote(owner)}`,
    'mkdir -p .codex-temp',
    'backup=$(mktemp -d "$PWD/.codex-temp/deps-XXXXXX")',
  ]
  if (revision) commands.push(
    'git clone --quiet --local --no-checkout . "$backup/source"',
    `git -C "$backup/source" checkout --quiet --detach ${shellQuote(revision)}`,
  )
  commands.push(
    '{ { [ ! -e node_modules ] && [ ! -L node_modules ]; } || mv node_modules "$backup/"; }',
    'mkdir node_modules',
  )
  if (revision) commands.push('ln -s "$PWD/node_modules" "$backup/source/node_modules"', 'cd "$backup/source"')
  commands.push('yarn install --frozen-lockfile')
  console.error(commands.join(' && '))
  return false
}

if (require.main === module) {
  process.exitCode = verifyInstalledPatches(...process.argv.slice(2)) ? 0 : 1
}
module.exports = { findUnappliedPatches, verifyInstalledPatches }
