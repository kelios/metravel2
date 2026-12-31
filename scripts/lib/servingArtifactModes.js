'use strict'

const fs = require('node:fs')
const path = require('node:path')
const { randomUUID } = require('node:crypto')

// Only call these writers for a fresh, owner-controlled serving copy. The
// source/frozen installation, private evidence and existing releases are never
// chmod'ed. The final candidate still passes the independent read-only guard.
const refuse = message => { throw new Error(`Serving artifact: ${message}`) }
const own = stat => typeof process.getuid !== 'function' || stat.uid === process.getuid()
const realDir = file => {
  const stat = fs.lstatSync(file)
  if (!stat.isDirectory() || stat.isSymbolicLink() || !own(stat)) refuse('unsafe directory')
  return fs.realpathSync(file)
}
const sameInode = (a, b) => a.dev === b.dev && a.ino === b.ino && a.uid === b.uid && a.gid === b.gid
const mode = stat => stat.mode & 0o777
const safeBits = stat => (stat.mode & 0o7022) === 0
const leafParts = relative => {
  if (typeof relative !== 'string' || path.isAbsolute(relative) || relative.includes('\\')) refuse('invalid relative path')
  const parts = relative.split('/')
  if (!parts.length || parts.some(part => !part || part === '.' || part === '..')) refuse('invalid relative path')
  return parts
}

// No following links or chmod through shared hardlinks; compare the opened
// inode with the checked lstat. Owner-exclusive build roots are required.
function setMode(file, wanted, directory = false) {
  const before = fs.lstatSync(file)
  if (!own(before) || before.isSymbolicLink() || !safeBits(before)
      || (directory ? !before.isDirectory() : !before.isFile() || before.nlink !== 1)
      || fs.realpathSync(file) !== file) refuse('unsafe mode target')
  const fd = fs.openSync(file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK
    | (directory ? fs.constants.O_DIRECTORY : 0))
  try {
    const opened = fs.fstatSync(fd)
    if (!sameInode(before, opened) || before.mode !== opened.mode || before.nlink !== opened.nlink) refuse('mode target changed')
    if (mode(opened) !== wanted) fs.fchmodSync(fd, wanted)
    const final = fs.fstatSync(fd)
    if (mode(final) !== wanted || !sameInode(final, fs.lstatSync(file))) refuse('mode target changed')
  } finally { fs.closeSync(fd) }
}

// Only the explicitly selected destination parent chain, never the outer
// workspace/temporary root. mkdir's inherited mask cannot leave a served child
// untraversable. Existing safe, accessible directories need no mutation.
function ensureParents(root, parts) {
  let dir = root
  for (const part of parts) {
    dir = path.join(dir, part)
    try { fs.mkdirSync(dir, { mode: 0o755 }) } catch (error) { if (error.code !== 'EEXIST') throw error }
    const stat = fs.lstatSync(dir)
    if (realDir(dir) !== dir || !safeBits(stat)) refuse('unsafe destination parent')
    if ((mode(stat) & 0o005) !== 0o005) setMode(dir, 0o755, true)
  }
  return dir
}

// Single regular file from an explicit allowlist. Copy into a fresh sibling
// then rename, so we never chmod the source or modify an existing hardlink.
// Executable classification is retained only for explicitly packaged runtime code.
function copyServingFile(root, relative, source, { preserveExecute = false } = {}) {
  const physical = realDir(path.resolve(root)), parts = leafParts(relative)
  const destDir = ensureParents(physical, parts.slice(0, -1))
  const destination = path.join(destDir, parts[parts.length - 1])
  const sourceStat = fs.lstatSync(source)
  if (!sourceStat.isFile() || sourceStat.isSymbolicLink()) refuse('unsafe copy source')
  const checkDestination = () => {
    try {
      const existing = fs.lstatSync(destination)
      if (!existing.isFile() || existing.isSymbolicLink() || !own(existing) || existing.nlink !== 1) refuse('unsafe copy destination')
    } catch (error) { if (error.code !== 'ENOENT') throw error }
  }
  checkDestination()
  const temporary = path.join(destDir, `.metravel-serving-${randomUUID()}`)
  let created = false
  try {
    fs.copyFileSync(source, temporary, fs.constants.COPYFILE_EXCL)
    created = true
    const wanted = preserveExecute && (mode(sourceStat) & 0o111) ? 0o755 : 0o644
    setMode(temporary, wanted)
    if (fs.realpathSync(destDir) !== destDir) refuse('destination parent changed')
    checkDestination()
    fs.renameSync(temporary, destination)
    created = false
    const final = fs.lstatSync(destination)
    if (!final.isFile() || final.isSymbolicLink() || !own(final) || final.nlink !== 1 || mode(final) !== wanted) refuse('copy mode mismatch')
  } finally { if (created) fs.unlinkSync(temporary) }
  return destination
}

// Only the exact copied dependency, never the frozen source or the wider SSR
// runtime. Prescan everything before mutation; cpSync preserves package modes.
function prepareCopiedExpoServerModes(root) {
  const absolute = path.resolve(root)
  if (path.basename(absolute) !== 'expo-server' || path.basename(path.dirname(absolute)) !== 'node_modules'
      || path.basename(path.dirname(path.dirname(absolute))) !== 'runtime') refuse('not the copied expo-server package')
  const physical = realDir(absolute), changes = []
  function visit(file) {
    const stat = fs.lstatSync(file)
    if (!own(stat) || stat.isSymbolicLink() || !safeBits(stat) || fs.realpathSync(file) !== file) refuse('unsafe copied package entry')
    if (stat.isDirectory()) {
      if ((mode(stat) & 0o005) !== 0o005) changes.push([file, 0o755, true])
      for (const name of fs.readdirSync(file)) visit(path.join(file, name))
    } else if (stat.isFile()) {
      if (stat.nlink !== 1) refuse('shared copied package file')
      if ((mode(stat) & 0o004) !== 0o004) changes.push([file, (mode(stat) & 0o111) ? 0o755 : 0o644, false])
    } else refuse('special copied package entry')
  }
  visit(physical)
  for (const [file, wanted, directory] of changes) setMode(file, wanted, directory)
}

// Complete public-only readback. The web export contract admits ordinary files
// and the explicit root provenance/security dotpaths, not private workspace
// metadata or links. No file is changed by this verifier.
function assertPublicClientModes(root) {
  const physical = realDir(path.resolve(root))
  function visit(file, relative) {
    const stat = fs.lstatSync(file)
    const parts = relative.split('/').filter(Boolean)
    if (parts.some((part, i) => part.startsWith('.') && !(i === 0 && (part === '.well-known' || part === '.build-source.json')))
        || /\.(?:pem|key|p12|pfx|jks|keystore)$/i.test(relative)) refuse(`private path refused: ${relative}`)
    if (stat.isSymbolicLink() || (!stat.isFile() && !stat.isDirectory())) refuse(`link/special path refused: ${relative || '.'}`)
    if (!own(stat) || !safeBits(stat)) refuse(`unsafe owner/mode: ${relative || '.'}`)
    const required = stat.isDirectory() ? 0o005 : 0o004
    if ((mode(stat) & required) !== required) refuse(`not accessible to serving uids: ${relative || '.'} (mode ${mode(stat).toString(8)})`)
    if (stat.isDirectory()) for (const name of fs.readdirSync(file)) visit(path.join(file, name), relative ? `${relative}/${name}` : name)
  }
  visit(physical, '')
}

if (require.main === module) {
  try { assertPublicClientModes(process.argv[2]) } catch (error) { console.error(error.message); process.exitCode = 1 }
}
module.exports = { copyServingFile, prepareCopiedExpoServerModes, assertPublicClientModes }
