import { createHash } from 'crypto';
import fs from 'fs';
import path from 'path';

import { makeTempDir, removeDir, runCli, runNodeCli } from './cli-test-utils';

const { copyServingFile, prepareCopiedExpoServerModes, assertPublicClientModes } = require('@/scripts/lib/servingArtifactModes');

describe('copy-public-files', () => {
  it('keeps travel hero preload script in the production copy allowlist', () => {
    const filePath = path.resolve(process.cwd(), 'scripts/copy-public-files.js');
    const source = fs.readFileSync(filePath, 'utf8');

    expect(source).toContain("'travel-hero-preload-v2.js'");
  });

  it('copies the canonical quest cover into the deploy artifact unchanged', () => {
    const scriptPath = path.resolve(process.cwd(), 'scripts/copy-public-files.js');
    const sourcePath = path.resolve(
      process.cwd(),
      'public/static/quests/quest-default-cover.svg',
    );
    const buildDir = makeTempDir('metravel-public-copy-');

    try {
      const result = runNodeCli([scriptPath, buildDir]);
      expect(result.status).toBe(0);

      const source = fs.readFileSync(sourcePath);
      const deployed = fs.readFileSync(
        path.join(buildDir, 'static/quests/quest-default-cover.svg'),
      );

      expect(deployed).toEqual(source);
      expect(createHash('sha256').update(source).digest('hex')).toBe(
        '41d0a0bdf5bed99aac43637f2e6ca20de65c565d00d846ce8f02af4abafc309d',
      );
    } finally {
      removeDir(buildDir);
    }
  });
});


describe('destination-only serving artifact permissions', () => {
  const mode = (file: string) => fs.statSync(file).mode & 0o777;
  it('copies Quill CSS and explicit web icons from their actual sources without changing source modes', () => {
    const root = makeTempDir('serving-public-modes-');
    const source = path.resolve(process.cwd(), 'node_modules/quill/dist/quill.snow.css');
    const sourceMode = mode(source);
    const sourceBytes = fs.readFileSync(source);
    try {
      const result = runCli('bash', ['-c', 'umask 077; exec "$NODE_BIN" "$SCRIPT" "$BUILD_DIR" --copy-web-icons'], {
        cwd: root,
        env: { NODE_BIN: process.execPath, SCRIPT: path.resolve(process.cwd(), 'scripts/copy-public-files.js'), BUILD_DIR: root },
      });
      expect(result.status).toBe(0);
      expect(fs.readFileSync(path.join(root, 'quill.snow.css'))).toEqual(sourceBytes);
      expect(mode(path.join(root, 'quill.snow.css'))).toBe(0o644);
      expect(mode(source)).toBe(sourceMode);
      const icon = path.resolve(process.cwd(), 'assets/icons/logo_yellow_60x60.png');
      expect(fs.readFileSync(path.join(root, 'assets/icons/logo_yellow_60x60.png'))).toEqual(fs.readFileSync(icon));
      expect(mode(path.join(root, 'assets/icons/logo_yellow_60x60.png'))).toBe(0o644);
      expect(mode(path.join(root, 'assets/icons'))).toBe(0o755);
    } finally { removeDir(root); }
  });

  it('fixes only fresh copies and prevents symlink/hardlink destination writes', () => {
    const root = makeTempDir('serving-copy-boundary-');
    const client = path.join(root, 'client');
    const source = path.join(root, 'private.css');
    try {
      fs.mkdirSync(client); fs.chmodSync(client, 0o755);
      fs.writeFileSync(source, 'body{}', { mode: 0o600 }); fs.chmodSync(source, 0o600);
      copyServingFile(client, 'assets/quill.snow.css', source);
      expect(mode(path.join(client, 'assets/quill.snow.css'))).toBe(0o644);
      expect(mode(source)).toBe(0o600);
      expect(() => assertPublicClientModes(client)).not.toThrow();
      fs.symlinkSync(source, path.join(client, 'link.css'));
      expect(() => copyServingFile(client, 'link.css', source)).toThrow('unsafe copy destination');
      expect(() => assertPublicClientModes(client)).toThrow('link/special path');
      fs.unlinkSync(path.join(client, 'link.css'));
      fs.linkSync(source, path.join(client, 'hard.css'));
      expect(() => copyServingFile(client, 'hard.css', source)).toThrow('unsafe copy destination');
      expect(mode(source)).toBe(0o600);
      fs.unlinkSync(path.join(client, 'hard.css'));
      fs.writeFileSync(path.join(client, '.env'), 'private', { mode: 0o600 });
      expect(() => assertPublicClientModes(client)).toThrow('private path refused');
      expect(mode(source)).toBe(0o600);
    } finally { removeDir(root); }
  });

  it('repairs only the explicitly copied expo-server package, not its frozen source or neighboring private runtime', () => {
    const root = makeTempDir('serving-expo-server-modes-');
    const source = path.join(root, 'source');
    const runtime = path.join(root, 'runtime');
    const copied = path.join(runtime, 'node_modules/expo-server');
    const privateFile = path.join(runtime, 'private');
    try {
      fs.mkdirSync(path.join(source, 'nested'), { recursive: true });
      fs.chmodSync(source, 0o700); fs.chmodSync(path.join(source, 'nested'), 0o700);
      fs.writeFileSync(path.join(source, 'nested', 'entry.js'), 'code', { mode: 0o600 });
      fs.writeFileSync(path.join(source, 'runner.sh'), 'exit 0', { mode: 0o700 });
      fs.chmodSync(path.join(source, 'nested', 'entry.js'), 0o600); fs.chmodSync(path.join(source, 'runner.sh'), 0o700);
      fs.mkdirSync(path.dirname(copied), { recursive: true });
      fs.writeFileSync(privateFile, 'private', { mode: 0o600 }); fs.chmodSync(privateFile, 0o600);
      fs.cpSync(source, copied, { recursive: true });
      prepareCopiedExpoServerModes(copied);
      expect(mode(copied)).toBe(0o755);
      expect(mode(path.join(copied, 'nested'))).toBe(0o755);
      expect(mode(path.join(copied, 'nested', 'entry.js'))).toBe(0o644);
      expect(mode(path.join(copied, 'runner.sh'))).toBe(0o755);
      expect(mode(source)).toBe(0o700);
      expect(mode(path.join(source, 'nested', 'entry.js'))).toBe(0o600);
      expect(mode(privateFile)).toBe(0o600);
      fs.linkSync(privateFile, path.join(copied, 'unsafe'));
      expect(() => prepareCopiedExpoServerModes(copied)).toThrow('shared copied package file');
      expect(mode(privateFile)).toBe(0o600);
      expect(() => prepareCopiedExpoServerModes(runtime)).toThrow('not the copied expo-server package');
    } finally { removeDir(root); }
  });
});
