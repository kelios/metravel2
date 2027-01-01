/** @jest-environment node */
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { makeTempDir, runNodeCli } = require('./cli-test-utils');
import { questPrivateSnapshot } from '../fixtures/questPublicProjection';

it('keeps exact per-locale rows and only one decoded catalogue memo', () => {
  const { createLazySsgCatalogs, serializeSsgCatalogs } = require('../../scripts/package-quest-web-builder.js');
  const originals = new Map(['ru', 'be', 'uk', 'pl', 'en'].map(locale => [locale, new Map([
    ['seo:label', locale + ' текст "quoted"'], ['seo:plural_one', 'one {{count}}'],
    ['seo:plural_other', 'other {{count}}'], ['seo:empty', ''],
  ])]));
  const serialized = JSON.parse(serializeSsgCatalogs(originals));
  expect(serialized.every(([, rows]: [string, unknown]) => typeof rows === 'string')).toBe(true);
  const lazy = createLazySsgCatalogs(serialized);
  expect(lazy.get('missing')).toBeUndefined();
  const first = lazy.get('ru');
  expect(first).toEqual(originals.get('ru'));
  expect(lazy.get('ru')).toBe(first);
  for (const locale of ['be', 'uk', 'pl', 'en']) {
    expect(lazy.get(locale)).toEqual(originals.get(locale));
  }
  expect(lazy.get('ru')).toEqual(first);
  expect(lazy.get('ru')).not.toBe(first);
});

it('packages a standalone pinned builder with its catalogue and bounded stdin/stdout receipt', async () => {
  const directory = makeTempDir('quest-web-builder-', { root: path.resolve(__dirname, '../../.codex-temp/jest') });
  try {
    const packaged = runNodeCli([path.resolve(__dirname, '../../scripts/package-quest-web-builder.js'), '--output-dir', directory], {}, { timeoutMs: 20000 });
    expect(packaged.status).toBe(0);
    const receipt = JSON.parse(fs.readFileSync(path.join(directory, '.quest-web-builder.json'), 'utf8'));
    const file = path.join(directory, 'quest-web-builder.cjs');
    expect(receipt).toEqual({ schema_version: 2,
      sha256: createHash('sha256').update(fs.readFileSync(file)).digest('hex'),
      // #4199, #5294: a 64 MiB header plus five 256 MiB locale sections.
      max_input_bytes: 1409286144, max_output_bytes: 33554432 });
    expect(JSON.parse(fs.readFileSync(path.join(directory, '.quest-web-builder.json'), 'utf8'))).toEqual(receipt);
    const result = runNodeCli([file], {}, { cwd: directory, input: JSON.stringify(questPrivateSnapshot()), timeoutMs: 20000 });
    expect(result.status).toBe(0);
    const projection = JSON.parse(result.stdout);
    expect(projection.pages.filter((entry: { kind: string }) => entry.kind === 'detail')).toHaveLength(5);
    expect(result.stdout).not.toMatch(/"(?:task|hint|answer_pattern|progress)"/);
    // #4204: on request the same artifact streams the same public bytes, one record per line.
    const streamed = runNodeCli([file], { QUEST_WEB_OUTPUT: 'ndjson-v1' }, { cwd: directory, input: JSON.stringify(questPrivateSnapshot()), timeoutMs: 20000 });
    expect(streamed.status).toBe(0);
    expect(streamed.stdout).toBe(['{"schema_version":2,"format":"ndjson-v1"}', ...projection.pages.map((page: unknown) => JSON.stringify(page)),
      JSON.stringify({ discovery: projection.discovery }), ''].join('\n'));
    const unknown = runNodeCli([file], { QUEST_WEB_OUTPUT: 'ndjson-v2' }, { cwd: directory, input: JSON.stringify(questPrivateSnapshot()), timeoutMs: 20000 });
    expect([unknown.status, unknown.stdout]).toEqual([1, '']);
    const invalid = runNodeCli([file, '--typo'], {}, { cwd: directory, timeoutMs: 20000 });
    expect(invalid.status).toBe(2);
    expect(invalid.stdout).toBe('');
    const malformed = runNodeCli([file], {}, { cwd: directory, input: '{"PRIVATE":"unterminated', timeoutMs: 20000 });
    expect(malformed.status).toBe(1);
    expect(malformed.stdout).toBe('');
    expect(malformed.stderr).not.toContain('PRIVATE');
  } finally { fs.rmSync(directory, { recursive: true, force: true }); }
}, 30000);
