import fs from 'fs';
import path from 'path';
import { makeTempDir, removeDir, runCli, runIsolatedCli } from './cli-test-utils';

const { REPO_LOCATION_GIT_ENV, scrubRepoLocationGitEnv } = require('@/scripts/lib/scrubRepoLocationGitEnv');

describe('scrubRepoLocationGitEnv (#3859)', () => {
  it('убирает только переменные расположения репозитория и называет их', () => {
    const env: Record<string, string> = {
      GIT_DIR: '/repo/.git',
      GIT_INDEX_FILE: '/repo/.git/index',
      GIT_WORK_TREE: '/repo',
      GIT_OPTIONAL_LOCKS: '0',
      GIT_AUTHOR_NAME: 'Owner',
      PATH: '/usr/bin',
    };
    expect(scrubRepoLocationGitEnv(env)).toEqual(['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE']);
    expect(env).toEqual({ GIT_OPTIONAL_LOCKS: '0', GIT_AUTHOR_NAME: 'Owner', PATH: '/usr/bin' });
    expect(REPO_LOCATION_GIT_ENV).toEqual(expect.arrayContaining(['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'GIT_COMMON_DIR']));
  });

  // Переменные хука на время fn; окружение восстанавливается целиком, включая удалённые ключи.
  const withEnv = async <T,>(patch: Record<string, string>, fn: () => T | Promise<T>): Promise<T> => {
    const saved = { ...process.env };
    Object.assign(process.env, patch);
    try {
      return await fn();
    } finally {
      for (const name of Object.keys(process.env)) if (!(name in saved)) delete process.env[name];
      Object.assign(process.env, saved);
    }
  };

  it('globalSetup Jest чистит окружение, которое унаследуют воркеры', async () => {
    const config = require('@/jest.config.js');
    expect(config.globalSetup).toBe('<rootDir>/scripts/jest-quality-gate-setup.js');
    const setup = require('@/scripts/jest-quality-gate-setup.js');
    // Лок уже взят родителем этого прогона: setup идёт по реентрантной ветке без побочных эффектов.
    const left = await withEnv(
      { MT_QUALITY_GATE_LOCK_OWNED: '1', GIT_DIR: '/repo/.git', GIT_INDEX_FILE: '/repo/.git/index', GIT_WORK_TREE: '/repo' },
      async () => {
        await setup();
        return REPO_LOCATION_GIT_ENV.filter((name: string) => name in process.env);
      },
    );
    expect(left).toEqual([]);
  });

  describe('настоящий git под окружением хука', () => {
    let dir = '';
    let worker = '';
    let fixture = '';
    const git = (cwd: string, ...args: string[]) => {
      const result = runIsolatedCli('git', args, cwd);
      if (result.status !== 0) throw new Error(`git ${args.join(' ')} failed: ${result.stderr}`);
      return result.stdout.trim();
    };

    beforeEach(() => {
      dir = makeTempDir('scrub-git-env-');
      worker = path.join(dir, 'working-repo');
      fixture = path.join(dir, 'fixture-repo');
      fs.mkdirSync(worker);
      fs.mkdirSync(fixture);
      git(worker, 'init', '-q', '-b', 'main');
      git(worker, 'config', 'user.email', 'owner@example.org');
      git(fixture, 'init', '-q', '-b', 'main');
    });

    afterEach(() => removeDir(dir));

    // Как в git-хуке: GIT_DIR указывает на рабочий репозиторий, а фикстура
    // пишет config через штатный runCli, который наследует process.env.
    const writeFixtureIdentity = (scrub: boolean) =>
      withEnv(
        { GIT_DIR: path.join(worker, '.git'), GIT_INDEX_FILE: path.join(worker, '.git/index'), GIT_WORK_TREE: worker },
        () => {
          if (scrub) scrubRepoLocationGitEnv(process.env);
          return runCli('git', ['config', 'user.email', 'fixture@example.invalid'], { cwd: fixture });
        },
      );

    it('без очистки фикстура переписывает подпись рабочего репозитория', async () => {
      expect((await writeFixtureIdentity(false)).status).toBe(0);
      expect(git(worker, 'config', '--get', 'user.email')).toBe('fixture@example.invalid');
    });

    it('после очистки git пишет в репозиторий своего cwd, рабочий не тронут', async () => {
      expect((await writeFixtureIdentity(true)).status).toBe(0);
      expect(git(worker, 'config', '--get', 'user.email')).toBe('owner@example.org');
      expect(git(fixture, 'config', '--get', 'user.email')).toBe('fixture@example.invalid');
    });
  });
});
