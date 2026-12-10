import path from 'path';
import { makeTempDir, removeDir, runIsolatedCli, writeJsonFile } from './cli-test-utils';

const {
  coAuthorsOf,
  findViolations,
  githubLoginOf,
  isAllowedEmail,
  loadAllowlist,
  parseArgs,
} = require('@/scripts/guard-commit-identities');

const SCRIPT = path.resolve(__dirname, '../../scripts/guard-commit-identities.js');
// Литералы собираются из частей: 40-hex строка в коде срабатывает в guard:env-secrets.
const ZERO_SHA = '0'.repeat(40);
const MISSING_SHA = 'deadbeef'.repeat(5);
const ALLOWLIST = { emails: ['owner@example.org', 'noreply@anthropic.com'], domains: ['metravel.by'] };

describe('guard-commit-identities: разбор подписей', () => {
  const allowlist = { emails: new Set(ALLOWLIST.emails), domains: ALLOWLIST.domains };

  it('сверяет адрес по точному списку и по своему домену без учёта регистра', () => {
    expect(isAllowedEmail('Owner@Example.org', allowlist)).toBe(true);
    expect(isAllowedEmail('codex@metravel.by', allowlist)).toBe(true);
    expect(isAllowedEmail('someone@metravel.by.evil.com', allowlist)).toBe(false);
    expect(isAllowedEmail('', allowlist)).toBe(false);
  });

  it('называет GitHub-аккаунт, которому GitHub припишет noreply-адрес', () => {
    expect(githubLoginOf('dot@users.noreply.github.com')).toBe('dot');
    expect(githubLoginOf('966309+Kelios@users.noreply.github.com')).toBe('kelios');
    expect(githubLoginOf('owner@example.org')).toBeNull();
  });

  it('читает каждую строку Co-authored-by, в том числе без разбираемого адреса', () => {
    expect(coAuthorsOf('fix\n\nCo-authored-by: dot <dot@users.noreply.github.com>\nco-authored-by: Claude <noreply@anthropic.com>\nCo-authored-by: без адреса\n')).toEqual([
      { name: 'dot', email: 'dot@users.noreply.github.com' },
      { name: 'Claude', email: 'noreply@anthropic.com' },
      { name: 'без адреса', email: '' },
    ]);
  });

  it('отдаёт нарушение по каждой чужой роли коммита', () => {
    const violations = findViolations([{
      sha: 'abc',
      authorName: 'Stranger',
      authorEmail: 'stranger@users.noreply.github.com',
      committerName: 'Owner',
      committerEmail: 'owner@example.org',
      message: 'm\n\nCo-authored-by: Guest <guest@example.com>\n',
    }], allowlist);
    expect(violations.map((v: { role: string; githubLogin: string | null }) => [v.role, v.githubLogin])).toEqual([
      ['author', 'stranger'],
      ['co-author', null],
    ]);
  });

  it('берёт диапазон из аргументов поверх окружения', () => {
    expect(parseArgs(['--base', 'b', '--head', 'h'], { BASE_SHA: 'x', HEAD_SHA: 'y' })).toMatchObject({ base: 'b', head: 'h' });
    expect(parseArgs([], { BASE_SHA: 'x', HEAD_SHA: 'y' })).toMatchObject({ base: 'x', head: 'y' });
  });

  it('штатный список проекта не пуст и пропускает наши подписи, но не dot', () => {
    const projectAllowlist = loadAllowlist(path.resolve(__dirname, '../../scripts/commit-identity-allowlist.json'));
    expect(isAllowedEmail('kelios@inbox.ru', projectAllowlist)).toBe(true);
    expect(isAllowedEmail('noreply@anthropic.com', projectAllowlist)).toBe(true);
    expect(isAllowedEmail('qa@metravel.by', projectAllowlist)).toBe(true);
    expect(isAllowedEmail('dot@users.noreply.github.com', projectAllowlist)).toBe(false);
  });
});

describe('guard-commit-identities: настоящий git-репозиторий', () => {
  let dir = '';
  let allowlistFile = '';
  const git = (...args: string[]) => {
    const result = runIsolatedCli('git', args, dir);
    if (result.status !== 0) throw new Error(`git ${args.join(' ')} failed: ${result.stderr}`);
    return result.stdout.trim();
  };
  const commit = (email: string, message: string) => {
    git('-c', 'user.name=Test', '-c', `user.email=${email}`, 'commit', '--allow-empty', '-q', '-m', message);
    return git('rev-parse', 'HEAD');
  };
  const guard = (base: string, head: string) => runIsolatedCli(process.execPath, [SCRIPT, '--base', base, '--head', head, '--allowlist', allowlistFile], dir);

  beforeEach(() => {
    dir = makeTempDir('guard-commit-identities-');
    allowlistFile = path.join(dir, 'allow.json');
    writeJsonFile(allowlistFile, ALLOWLIST);
    git('init', '-q', '-b', 'main');
    git('config', 'commit.gpgsign', 'false');
  });

  afterEach(() => removeDir(dir));

  it('пропускает диапазон из наших подписей и нашего соавтора', () => {
    const base = commit('owner@example.org', 'base');
    const head = commit('owner@example.org', 'feat\n\nCo-Authored-By: Claude <noreply@anthropic.com>');
    const result = guard(base, head);
    expect(result.status).toBe(0);
    expect(result.stdout).toContain('коммитов проверено: 1');
  });

  it('краснеет на чужом соавторе из squash-merge и называет аккаунт', () => {
    const base = commit('owner@example.org', 'base');
    const head = commit('owner@example.org', 'fix (#31)\n\nCo-authored-by: dot <dot@users.noreply.github.com>');
    const result = guard(base, head);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('co-author: dot <dot@users.noreply.github.com>');
    expect(result.stderr).toContain('аккаунту «dot»');
  });

  it('краснеет на чужом авторе и проверяет только head при нулевом base новой ветки', () => {
    commit('stranger@example.com', 'old foreign commit');
    const head = commit('owner@example.org', 'ours');
    expect(guard(ZERO_SHA, head).status).toBe(0);
    const foreignHead = commit('stranger@example.com', 'new foreign commit');
    const result = guard('', foreignHead);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('author: Test <stranger@example.com>');
  });

  it('после force-push докачивает недостижимый base из origin и проверяет переписанные коммиты', () => {
    const remote = path.join(dir, 'remote');
    git('init', '-q', '-b', 'main', remote);
    const inRemote = (...args: string[]) => git('-C', remote, ...args);
    inRemote('config', 'uploadpack.allowAnySHA1InWant', 'true');
    inRemote('-c', 'user.name=Test', '-c', 'user.email=owner@example.org', 'commit', '--allow-empty', '-q', '-m', 'old main');
    const before = inRemote('rev-parse', 'HEAD');
    inRemote('-c', 'user.name=Test', '-c', 'user.email=owner@example.org', 'commit', '--allow-empty', '-q', '--amend', '-m', 'rewritten main');
    git('remote', 'add', 'origin', remote);
    const head = commit('stranger@example.com', 'rewritten foreign commit');
    expect(runIsolatedCli('git', ['cat-file', '-e', `${before}^{commit}`], dir).status).not.toBe(0);
    const result = guard(before, head);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('author: Test <stranger@example.com>');
  });

  it('пропускает удаление ветки с нулевым head', () => {
    const base = commit('owner@example.org', 'base');
    const result = guard(base, ZERO_SHA);
    expect(result.status).toBe(0);
    expect(result.stdout).toContain('коммитов проверено: 0');
  });

  it('падает с кодом 2, если диапазон не прочитать', () => {
    const head = commit('owner@example.org', 'only');
    const result = guard(MISSING_SHA, head);
    expect(result.status).toBe(2);
    expect(result.stderr).toContain('failed');
  });
});
