// Generated directories shared by Metro's file map and Jest's discovery.
const artifactDirectories = [
  'dist',
  'coverage',
  'output',
  'tmp',
  'test-results',
  'playwright-report',
  '.playwright-report-extracted',
  '.pwtrace_tmp',
  '.pwtrace_tmp_wizard',
  'lighthouse-reports',
  '.codex-temp',
  '.codex-debug',
  '.claude/worktrees',
]

const pathPattern = (posixPath, separator = '/') => posixPath.split('/')
  .map((part) => part.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&'))
  .join(separator)

module.exports = { artifactDirectories, pathPattern }
