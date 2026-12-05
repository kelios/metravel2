import fs from 'fs';
import path from 'path';

import { makeTempDir, removeDir, runNodeCli } from './cli-test-utils';

const DAY_MS = 24 * 60 * 60 * 1000;
const sourcePath = path.resolve(process.cwd(), 'public/.well-known/security.txt');

function fields(text: string) {
  const result = new Map<string, string[]>();
  text.split('\n').forEach((line) => {
    const match = /^([A-Za-z-]+):\s*(.+)$/.exec(line);
    if (!match) return;
    const name = match[1].toLowerCase();
    result.set(name, [...(result.get(name) || []), match[2].trim()]);
  });
  return result;
}

// RFC 9116: an expired security.txt must be treated as stale, so this test
// turns red 60 days before Expires to leave time for renewal (#3661).
describe('security.txt', () => {
  const parsed = fields(fs.readFileSync(sourcePath, 'utf8'));

  it('names a contact, the canonical URL and the languages a report may use', () => {
    expect(parsed.get('contact')).toEqual(['https://metravel.by/contact']);
    expect(parsed.get('canonical')).toEqual(['https://metravel.by/.well-known/security.txt']);
    expect(parsed.get('preferred-languages')?.[0].split(/,\s*/)).toEqual(['ru', 'en', 'be', 'uk', 'pl']);
  });

  it('expires once, at least 60 days and at most a year ahead', () => {
    const expires = parsed.get('expires') || [];
    expect(expires).toHaveLength(1);
    const at = Date.parse(expires[0]);
    expect(Number.isNaN(at)).toBe(false);
    expect(at - Date.now()).toBeGreaterThanOrEqual(60 * DAY_MS);
    expect(at - Date.now()).toBeLessThanOrEqual(366 * DAY_MS);
  });

  it('is copied into the deploy artifact, which Expo skips for dot-directories', () => {
    const buildDir = makeTempDir('metravel-security-txt-');
    try {
      const result = runNodeCli([path.resolve(process.cwd(), 'scripts/copy-public-files.js'), buildDir]);
      expect(result.status).toBe(0);
      expect(fs.readFileSync(path.join(buildDir, '.well-known/security.txt'), 'utf8'))
        .toBe(fs.readFileSync(sourcePath, 'utf8'));
    } finally {
      removeDir(buildDir);
    }
  });
});
