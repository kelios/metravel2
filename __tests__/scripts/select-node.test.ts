import fs from 'fs';
import path from 'path';
import { runCli, writeTextFile, makeTempDir, removeDir } from './cli-test-utils';

// Git-хуки и use-node.sh выбирают Node через scripts/lib/select-node.sh. Хук
// наследует PATH оболочки, запустившей коммит; там может оказаться Node 20 или
// сломанный Homebrew-keg, а Node 22 лежит в nvm и в PATH не попадает.
const repositoryRoot = process.cwd();
const helper = path.join(repositoryRoot, 'scripts/lib/select-node.sh');
const realNodeDir = path.dirname(process.execPath);
const SYSTEM_PATH = '/usr/bin:/bin';

describe('select-node.sh', () => {
  let fixture: string;
  let fakeBin: string;
  let nvmBin: string;

  beforeEach(() => {
    fixture = makeTempDir('select-node-', { root: path.join(repositoryRoot, '.codex-temp/ops') });
    fakeBin = path.join(fixture, 'fake-bin');
    nvmBin = path.join(fixture, 'nvm/versions/node/v22.13.1/bin');
    fs.mkdirSync(nvmBin, { recursive: true });
    fs.symlinkSync(process.execPath, path.join(nvmBin, 'node'));
  });

  afterEach(() => removeDir(fixture));

  const writeFakeNode = (body: string) => {
    writeTextFile(path.join(fakeBin, 'node'), `#!/bin/sh\n${body}\n`);
    fs.chmodSync(path.join(fakeBin, 'node'), 0o755);
  };

  const select = (pathValue: string) => runCli('sh', ['-c', [
    '. "$1"',
    'metravel_select_node "$2"; status=$?',
    'echo "PATH=$PATH"',
    'node -v',
    'exit $status',
  ].join('\n'), 'sh', helper, repositoryRoot], {
    // Без пустого списка Homebrew-Node машины с закреплённой версией обошёл бы
    // фикстурный nvm, когда тесты идут на другой Node 22 (#4766).
    env: { PATH: pathValue, HOME: fixture, NVM_DIR: path.join(fixture, 'nvm'), METRAVEL_NODE_SYSTEM_PREFIXES: '' },
  });

  it('replaces an unsupported Node 20 on PATH with the installed Node 22', () => {
    const preload = path.join(fixture, 'node20.cjs');
    writeTextFile(preload, "Object.defineProperty(process, 'version', { value: 'v20.11.0' });\n");
    writeFakeNode([
      'if [ "$1" = "-v" ]; then echo v20.11.0; exit 0; fi',
      `exec "${process.execPath}" --require "${preload}" "$@"`,
    ].join('\n'));

    const result = select(`${fakeBin}:${SYSTEM_PATH}`);

    expect(result.status).toBe(0);
    expect(result.stdout).toContain(`PATH=${nvmBin}:${fakeBin}:`);
    expect(result.stdout.trim().split('\n').pop()).toBe(process.version);
    expect(result.stdout).toContain(`select-node: Node ${process.version} из ${nvmBin}`);
    expect(result.stderr).toBe('');
  });

  it('finds Node 22 when the node on PATH does not start at all', () => {
    // Как Homebrew-keg без своей dylib: dyld падает до запуска скрипта.
    writeFakeNode('echo "dyld: Library not loaded" >&2; exit 134');

    const result = select(`${fakeBin}:${SYSTEM_PATH}`);

    expect(result.status).toBe(0);
    expect(result.stdout.trim().split('\n').pop()).toBe(process.version);
  });

  it('leaves PATH untouched when the node on PATH is already supported', () => {
    const pathValue = `${realNodeDir}:${SYSTEM_PATH}`;

    const result = select(pathValue);

    expect(result.status).toBe(0);
    expect(result.stdout).toContain(`PATH=${pathValue}\n`);
    expect(result.stderr).toBe('');
  });
});
