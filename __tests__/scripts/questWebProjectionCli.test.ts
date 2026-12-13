const path = require('node:path');
const { Readable, Writable } = require('node:stream');
const { buildQuestWebProjection } = require('@/scripts/lib/questWebProjection');
const { runProjectionCli } = require('@/scripts/lib/questWebProjectionCli');
const { loadSsgCatalogs } = require('@/i18n/babel-inline-plugin');
import { makeTempDir, removeDir, runCli, writeTextFile } from './cli-test-utils';
import { questPrivateSnapshot } from '../fixtures/questPublicProjection';

const catalogs = loadSsgCatalogs(path.resolve(__dirname, '../..')).catalogs;

// The backend writes Python canonical JSON: sorted keys at every level.
function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.keys(value).sort().map((key) => [key, canonical((value as Record<string, unknown>)[key])]));
  }
  return value;
}

async function project(input: string, limits?: { header: number; locale: number; stream: number }) {
  let stdout = '', stderr = '';
  const sink = (write: (text: string) => void) => new Writable({ write(chunk: Buffer, _encoding: string, done: () => void) { write(chunk.toString()); done(); } });
  const ok = await runProjectionCli(catalogs, { input: Readable.from([Buffer.from(input)]), ...(limits ? { limits } : {}),
    output: sink((text) => { stdout += text; }), error: sink((text) => { stderr += text; }) });
  return { ok, stdout, stderr };
}

describe('quest web builder CLI', () => {
  afterEach(() => { process.exitCode = 0; });

  it('streams output byte-identical to the whole-corpus projection while loading one locale at a time', async () => {
    const source = questPrivateSnapshot();
    const expected = JSON.stringify(buildQuestWebProjection(source, catalogs)) + '\n';
    for (const input of [JSON.stringify(canonical(source)), JSON.stringify(source, null, 2)]) {
      const result = await project(input);
      expect(result).toEqual({ ok: true, stdout: expected, stderr: '' });
    }
  });

  it('reads a regular-file stdin by position with the same bytes', () => {
    const source = questPrivateSnapshot();
    const expected = JSON.stringify(buildQuestWebProjection(source, catalogs)) + '\n';
    const directory = makeTempDir('quest-web-cli-');
    try {
      const input = path.join(directory, 'input.json');
      writeTextFile(input, JSON.stringify(canonical(source)));
      const result = runCli('/bin/sh', ['-c', `exec "$0" scripts/build-quest-web-projection.js < "$1"`, process.execPath, input]);
      expect(result.status).toBe(0);
      expect(result.stdout).toBe(expected);
    } finally {
      removeDir(directory);
    }
  });

  // #4199: the header and each locale's bundles section are bounded on their own,
  // measured as the backend writer measures them.
  describe('per-section input bounds', () => {
    const sections = (text: string) => {
      const bundles = (canonical(questPrivateSnapshot()) as { bundles: Record<string, unknown> }).bundles;
      const sizes = Object.fromEntries(Object.entries(bundles).map(([locale, value]) => [locale, Buffer.byteLength(JSON.stringify(value))]));
      const header = Buffer.byteLength(text) - Object.values(sizes).reduce((sum, size) => sum + size, 0);
      return { sizes, header, largest: Math.max(...Object.values(sizes)) };
    };

    it('builds an input larger than any one unit when every section is within its bound', async () => {
      const text = JSON.stringify(canonical(questPrivateSnapshot()));
      const { header, largest } = sections(text);
      expect(Buffer.byteLength(text)).toBeGreaterThan(Math.max(header, largest));
      const expected = JSON.stringify(buildQuestWebProjection(questPrivateSnapshot(), catalogs)) + '\n';
      const result = await project(text, { header, locale: largest, stream: Buffer.byteLength(text) });
      expect(result).toEqual({ ok: true, stdout: expected, stderr: '' });
    });

    it.each([
      ['a locale section', (header: number, largest: number) => ({ header, locale: largest - 1 }),
        (sizes: Record<string, number>, largest: number) => `input.${Object.keys(sizes).sort().find((key) => sizes[key] === largest)}`],
      ['the header', (header: number, largest: number) => ({ header: header - 1, locale: largest }), () => 'input.header'],
    ])('fails closed when %s is one byte over its bound, naming the unit', async (_label, bound, unit) => {
      const text = JSON.stringify(canonical(questPrivateSnapshot()));
      const { sizes, header, largest } = sections(text);
      const result = await project(text, { ...bound(header, largest), stream: Buffer.byteLength(text) });
      expect(result.ok).toBe(false);
      expect(result.stderr).toBe(`Quest public projection bound exceeded: ${unit(sizes, largest)}\n`
        + 'Quest public projection rejected the private snapshot\n');
    });

    it('keeps a resident stream within the stream bound', async () => {
      const text = JSON.stringify(canonical(questPrivateSnapshot()));
      const result = await project(text, { header: 1 << 30, locale: 1 << 30, stream: Buffer.byteLength(text) - 1 });
      expect(result.ok).toBe(false);
    });
  });

  it.each([
    ['truncated', (text: string) => text.slice(0, -1)],
    ['trailing data', (text: string) => `${text}{}`],
    ['malformed locale bundle', (text: string) => text.replace('"be":{', '"be":{,')],
    // Bundles are parsed lazily; one no page reads must still be valid JSON, as for JSON.parse.
    ['malformed bundle no page reads', (text: string) => text.replace('"be":{', '"be":{"0/unread":{"title":tru},')],
    ['missing RU bundles', (text: string) => text.replace('"ru":{', '"xx":{')],
    ['malformed value of a repeated key', (text: string) => `{"zz":tru,"zz":1,${text.slice(1)}`],
  ])('fails closed without echoing a %s snapshot', async (_label, corrupt) => {
    const result = await project(corrupt(JSON.stringify(canonical(questPrivateSnapshot()))));
    expect(result.ok).toBe(false);
    expect(result.stderr).toBe('Quest public projection rejected the private snapshot\n');
    expect(process.exitCode).toBe(1);
  });
});
