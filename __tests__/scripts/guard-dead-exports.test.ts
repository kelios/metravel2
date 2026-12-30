import path from 'path';
import { makeTempDir, removeDir, runNodeCli, writeJsonFile, writeTextFile } from './cli-test-utils';

const { collectExports, findings, readAllowlist, ALLOWLIST_PATH } = require('@/scripts/guard-dead-exports');
const guardPath = path.resolve(process.cwd(), 'scripts/guard-dead-exports.js');
const temporaryRoots: string[] = [];

function fixture(files: Record<string, string>, entries: Array<Record<string, string>> = []) {
  const root = makeTempDir('metravel-dead-exports-');
  temporaryRoots.push(root);
  writeJsonFile(path.join(root, 'tsconfig.json'), { compilerOptions: { paths: { '@/*': ['./*'] }, typeRoots: ['./types'] } });
  writeJsonFile(path.join(root, ALLOWLIST_PATH), { entries });
  for (const [file, text] of Object.entries(files)) writeTextFile(path.join(root, file), text);
  return root;
}

const deadNames = (files: Record<string, string>): string[] =>
  collectExports(fixture(files)).dead.map((entry: { path: string; name: string }) => `${entry.path}#${entry.name}`);

const page = (body: string) => `${body}\nexport default function Page() { return null }\n`;

afterEach(() => { while (temporaryRoots.length) removeDir(temporaryRoots.pop()!); });

describe('guard:dead-exports (#5540)', () => {
  it('reports an export that only a test or an e2e spec reads', () => {
    expect(deadNames({
      'app/index.tsx': page("import { live } from '@/utils/a'\nlive()"),
      'utils/a.ts': 'export const live = () => 1\nexport const dead = () => 2\n',
      '__tests__/a.test.ts': "import { dead } from '@/utils/a'\ndead()\n",
      'e2e/a.spec.ts': "import { dead } from '../utils/a'\ndead()\n",
    })).toEqual(['utils/a.ts#dead']);
  });

  it('keeps an export alive through live code of its own module, not through dead code', () => {
    expect(deadNames({
      'app/index.tsx': page("import { live } from '@/utils/a'\nlive()"),
      'utils/a.ts': 'export const helper = () => 1\nexport const live = () => helper()\nexport const tail = () => 2\nexport const dead = () => tail()\n',
    })).toEqual(['utils/a.ts#dead', 'utils/a.ts#tail']);
  });

  it('follows named, aliased and star re-exports and reports an unread re-export', () => {
    expect(deadNames({
      'app/index.tsx': page("import { renamed, starred } from '@/utils/facade'\nrenamed(starred)"),
      'utils/facade.ts': "export { one as renamed, two } from './a'\nexport * from './b'\n",
      'utils/a.ts': 'export const one = (x: unknown) => x\nexport const two = 2\n',
      'utils/b.ts': 'export const starred = 1\nexport const unread = 2\n',
    })).toEqual(['utils/a.ts#two', 'utils/b.ts#unread', 'utils/facade.ts#two']);
  });

  it.each([
    ['namespace import', "import * as a from '@/utils/a'\na.live()"],
    ['require field', "require('@/utils/a').live()"],
    ['require destructuring', "const { live } = require('@/utils/a')\nlive()"],
    ['dynamic import with then', "void import('@/utils/a').then((m) => m.live())"],
    ['dynamic import with catch before then', "void import('@/utils/a').catch(() => null).then((m) => m?.live())"],
    ['awaited dynamic import with catch', "export const run = async () => { const m = await import('@/utils/a').catch(() => null); m?.live() }"],
    ['awaited dynamic import', "export const run = async () => { const m = await import('@/utils/a'); m.live() }"],
  ])('reads only the named field: %s', (_label, body) => {
    expect(deadNames({
      'app/index.tsx': page(body),
      'utils/a.ts': 'export const live = () => 1\nexport const dead = () => 2\n',
    })).toEqual(['utils/a.ts#dead']);
  });

  it('falls back to the export name when the whole namespace escapes', () => {
    expect(deadNames({
      'app/index.tsx': page("import * as a from '@/utils/a'\nimport { pick } from '@/utils/pick'\npick(a)"),
      'utils/pick.ts': 'export const pick = (m: { live: () => number }) => m.live()\n',
      'utils/a.ts': 'export const live = () => 1\nexport const dead = () => 2\n',
    })).toEqual(['utils/a.ts#dead']);
  });

  it('counts a script that names both the module path and the export', () => {
    const files = {
      'app/index.tsx': page("import { live } from '@/utils/a'\nlive()"),
      'utils/a.ts': 'export const live = () => 1\nexport const forScript = () => 2\n',
    };
    expect(deadNames({ ...files, 'scripts/run.js': "const { forScript } = load('utils/a.ts')\nforScript()\n" })).toEqual([]);
    expect(deadNames({ ...files, 'scripts/run.js': "const forScript = 1\nmodule.exports = forScript\n" })).toEqual(['utils/a.ts#forScript']);
  });

  it('skips types, route exports, default exports and modules the application never reaches', () => {
    expect(deadNames({
      'app/index.tsx': page("import { live } from '@/utils/a'\nlive()\nexport const loader = () => 1"),
      'utils/a.ts': 'export type T = string\nexport interface I { a: 1 }\nexport const live = () => 1\nexport default { live }\n',
      'utils/orphan.ts': 'export const orphan = 1\n',
    })).toEqual([]);
  });

  it('allows reset-for-tests hooks by name and nothing that merely resembles them', () => {
    const root = fixture({
      'app/index.tsx': page("import { live } from '@/utils/a'\nlive()"),
      'utils/a.ts': 'export const live = () => 1\nexport const resetCacheForTests = () => 1\nexport const __resetCache = () => 1\nexport const resetCache = () => 1\n',
    });
    expect(findings(collectExports(root), []).dead.map((entry: { name: string }) => entry.name)).toEqual(['resetCache']);
  });

  describe('CLI and allowlist', () => {
    const source = (body: string) => ({ 'app/index.tsx': page("import { live } from '@/utils/a'\nlive()"), 'utils/a.ts': `export const live = () => 1\n${body}` });
    const entry = { path: 'utils/a.ts', name: 'dead', reason: 'fixture' };

    it('fails on a returned dead export and passes once it is removed', () => {
      const red = runNodeCli([guardPath, fixture(source('export const dead = 1\n'))]);
      expect(red.status).toBe(1);
      expect(red.stderr).toContain('utils/a.ts:2 — экспорт dead');
      const green = runNodeCli([guardPath, fixture(source(''))]);
      expect(green.status).toBe(0);
      expect(green.stdout).toContain('Dead exports: OK');
    });

    it('accepts a reasoned entry and fails when its export is gone', () => {
      expect(runNodeCli([guardPath, fixture(source('export const dead = 1\n'), [entry])]).status).toBe(0);
      const stale = runNodeCli([guardPath, fixture(source(''), [entry])]);
      expect(stale.status).toBe(1);
      expect(stale.stderr).toContain('utils/a.ts#dead не нужна');
    });

    it('only hints when an allowlisted export is read again', () => {
      const result = runNodeCli([guardPath, fixture({ ...source('export const dead = 1\n'), 'app/two.tsx': page("import { dead } from '@/utils/a'\nvoid dead") }, [entry])]);
      expect(result.status).toBe(0);
      expect(result.stdout).toContain('utils/a.ts#dead снова читают');
    });

    it('rejects an entry without a reason', () => {
      expect(() => readAllowlist(fixture({}, [{ path: 'utils/a.ts', name: 'dead', reason: ' ' }]))).toThrow('нужны path, name и reason');
    });
  });
});
