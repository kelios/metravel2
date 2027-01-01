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

async function project(input: string, limits?: { header: number; locale: number; stream: number },
  output: { format?: string; inputLifecycle?: boolean; outputLimits?: { locale: number; discovery: number; pages: number } } = {}) {
  let stdout = '', stderr = '';
  const sink = (write: (text: string) => void) => new Writable({ write(chunk: Buffer, _encoding: string, done: () => void) { write(chunk.toString()); done(); } });
  const ok = await runProjectionCli(catalogs, { input: Readable.from([Buffer.from(input)]), ...(limits ? { limits } : {}), ...output,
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

  it('only emits exact consumed locale byte ranges for opt-in regular-file NDJSON stdin', async () => {
    const source = questPrivateSnapshot();
    const text = JSON.stringify(canonical(source));
    const regular = makeTempDir('quest-web-input-lifecycle-');
    try {
      const input = path.join(regular, 'input.json');
      writeTextFile(input, text);
      const pipe = await project(text, undefined, { format: 'ndjson-v1', inputLifecycle: true });
      expect(pipe.ok).toBe(true);
      expect(pipe.stderr).toBe('');
      const result = runCli('/bin/sh', ['-c', `export QUEST_WEB_OUTPUT=ndjson-v1 QUEST_WEB_INPUT_LIFECYCLE=1; exec "$0" scripts/build-quest-web-projection.js < "$1"`, process.execPath, input]);
      expect(result.status).toBe(0);
      expect(result.stdout).toBe(pipe.stdout);
      const ranges = result.stderr.trim().split('\n').map((line: string) => {
        const match = /^Quest projection consumed locale=(ru|be|uk|pl|en) start=(\d+) end=(\d+)$/.exec(line);
        expect(match).not.toBeNull();
        return match!;
      });
      expect(ranges.map((r: string[]) => r[1])).toEqual(['ru', 'be', 'uk', 'pl', 'en']);
      const bytes = Buffer.from(text);
      for (const [, locale, start, end] of ranges) {
        expect(Number(start)).toBeLessThan(Number(end));
        expect(JSON.parse(bytes.subarray(Number(start), Number(end)).toString())).toEqual(source.bundles[locale as keyof typeof source.bundles]);
      }
    } finally {
      removeDir(regular);
    }
  });

  // #5430: the number of quests is not limited, so 501 and 701 distinct
  // identities both build. The byte and page controls remain independent.
  function capacityProse(seed: number) {
    let state = seed;
    return Array.from({ length: 5 }, () => Array.from({ length: 18 }, () => {
      let word = '';
      for (let i = 0; i < 8; i += 1) { state = state * 48271 % 2147483647; word += String.fromCharCode(97 + state % 26); }
      return word;
    }).join(' ') + '.').join(' ');
  }

  function boundedCorpus(count: number) {
    const template = questPrivateSnapshot();
    const snapshot = { ...template, catalog: [] as typeof template.catalog,
      source_snapshot: { ...template.source_snapshot, quests: [] as typeof template.source_snapshot.quests },
      bundles: Object.fromEntries(Object.keys(template.bundles).map((locale) => [locale, {}])) as typeof template.bundles };
    for (let index = 0; index < count; index += 1) {
      const id = 1000 + index;
      const cityId = 100 + Math.floor(index / 3);
      const slug = `capacity-walk-${id}`;
      const cityName = `Город ${String.fromCharCode(97 + Math.floor(cityId / 26), 97 + cityId % 26)}`;
      const quest = { ...template.catalog[0], id, quest_id: slug, city_id: String(cityId),
        city_alias: `capacity-city-${cityId}`, city_name: cityName, city_name_canonical: cityName,
        title: `Quest ${id}` };
      snapshot.catalog.push(quest);
      const source = structuredClone(template.source_snapshot.quests[0]);
      source.quest_pk = id; source.city_id = cityId; source.quest_slug = slug;
      for (const [locale, revision] of Object.entries(source.locales)) {
        if (locale !== 'ru') { revision.published = false; revision.complete = false; }
      }
      snapshot.source_snapshot.quests.push(source);
      const bundle = structuredClone(template.bundles.ru['7/fixture-city-walk']);
      Object.assign(bundle, { id, quest_id: slug, title: quest.title });
      Object.assign(bundle.city, { id: cityId, name: cityName, name_canonical: cityName, name_localized: cityName });
      bundle.steps.forEach((step, stepIndex) => {
        step.id = id * 100 + stepIndex;
        step.story = capacityProse(100003 + index * 100000 + stepIndex * 7103);
      });
      snapshot.bundles.ru[`${cityId}/${slug}`] = bundle;
    }
    return snapshot;
  }

  it.each([501, 701])('accepts %i distinct quests under unchanged page and byte bounds', async (count) => {
    const result = await project(JSON.stringify(canonical(boundedCorpus(count))), undefined, { format: 'ndjson-v1' });
    expect(result.ok).toBe(true);
    const records = result.stdout.trim().split('\n').map((line) => JSON.parse(line));
    expect(records.at(-1).discovery.catalog).toHaveLength(count);
    expect(records.filter((row) => row.kind === 'detail')).toHaveLength(count);
  }, 120_000);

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

  // #4204: the worker asks for bounded lines; every language and the discovery
  // carry their own budget, counted in UTF-8 bytes with each LF.
  describe('ndjson-v1 output', () => {
    const HEADER = '{"schema_version":2,"format":"ndjson-v1"}\n';
    const REJECTED = 'Quest public projection rejected the private snapshot\n';
    const input = () => JSON.stringify(canonical(questPrivateSnapshot()));
    const expected = () => {
      const { pages, discovery } = buildQuestWebProjection(questPrivateSnapshot(), catalogs);
      const lines: string[] = pages.map((page: unknown) => JSON.stringify(page) + '\n');
      const usage: Record<string, number> = {};
      pages.forEach((page: { locale: string }, index: number) => {
        usage[page.locale] = (usage[page.locale] || 0) + Buffer.byteLength(lines[index]);
      });
      return { pages, lines, usage, trailer: JSON.stringify({ discovery }) + '\n' };
    };
    const stream = (outputLimits: { locale: number; discovery: number; pages: number }) => project(input(), undefined, { format: 'ndjson-v1', outputLimits });

    it('writes the header, every page of the document in order and the discovery, byte for byte', async () => {
      const { pages, lines, trailer } = expected();
      const result = await project(input(), undefined, { format: 'ndjson-v1' });
      expect(result).toEqual({ ok: true, stdout: HEADER + lines.join('') + trailer, stderr: '' });
      // The same public bytes as the default document, record by record.
      const document = (await project(input())).stdout;
      expect(document).toBe(JSON.stringify({ schema_version: 2, pages, discovery: JSON.parse(trailer).discovery }) + '\n');
      expect(pages.map((page: { locale: string }) => page.locale)).toEqual(expect.arrayContaining(['ru', 'be', 'uk', 'pl', 'en']));
      expect(result.stdout).not.toMatch(/"(?:task|hint|answer_pattern|progress)"/);
    });

    it('charges each language its own UTF-8 bytes with LF, so the sum may pass any one budget', async () => {
      const { pages, lines, usage, trailer } = expected();
      const largest = Math.max(...Object.values(usage));
      // Multibyte text: a character count would under-charge the unit.
      expect(usage.ru).toBeGreaterThan(lines.filter((_line, index) => pages[index].locale === 'ru').join('').length);
      expect(Object.values(usage).reduce((sum, bytes) => sum + bytes, 0)).toBeGreaterThan(largest);
      const result = await stream({ locale: largest, discovery: Buffer.byteLength(trailer), pages: lines.length });
      expect(result).toEqual({ ok: true, stdout: HEADER + lines.join('') + trailer, stderr: '' });
    });

    it('fails closed one byte past a language budget, before the refused record, naming the unit', async () => {
      const { pages, lines, usage, trailer } = expected();
      const largest = Math.max(...Object.values(usage));
      const unit = Object.keys(usage).find((locale) => usage[locale] === largest) as string;
      const result = await stream({ locale: largest - 1, discovery: Buffer.byteLength(trailer), pages: lines.length });
      expect(result.ok).toBe(false);
      expect(result.stderr).toBe(`Quest public projection bound exceeded: output.${unit}\n${REJECTED}`);
      // Every record before the refused one is whole; the refused one and the discovery are absent.
      const last = pages.map((page: { locale: string }) => page.locale).lastIndexOf(unit);
      expect(result.stdout).toBe(HEADER + lines.slice(0, last).join(''));
      expect(process.exitCode).toBe(1);
    });

    it.each([
      ['the discovery', (trailer: string, count: number) => ({ discovery: Buffer.byteLength(trailer) - 1, pages: count }), 'output.discovery', (lines: string[]) => lines.join('')],
      ['the page count', (trailer: string, count: number) => ({ discovery: Buffer.byteLength(trailer), pages: count - 1 }), 'pages', (lines: string[]) => lines.slice(0, -1).join('')],
    ])('fails closed past %s bound', async (_label, bound, unit, written) => {
      const { lines, trailer } = expected();
      const result = await stream({ locale: 1 << 30, ...bound(trailer, lines.length) });
      expect(result).toEqual({ ok: false, stdout: HEADER + written(lines), stderr: `Quest public projection bound exceeded: ${unit}\n${REJECTED}` });
    });

    it.each(['', 'json', 'ndjson-v2'])('rejects the unknown output %j without writing', async (format) => {
      expect(await project(input(), undefined, { format })).toEqual({ ok: false, stdout: '', stderr: REJECTED });
    });

    it('fails closed on a page outside the publication locales without writing it', () => {
      const { streamProjection } = require('@/scripts/lib/questWebProjectionOutput');
      let written = '';
      const sink = { write: (chunk: string | Buffer) => { written += chunk.toString(); } };
      const project = (emit: (page: unknown) => void) => { emit({ locale: 'de', secret: 'private' }); return []; };
      let failure: { message?: string; unit?: string } | undefined;
      try { streamProjection(sink, project); } catch (error) { failure = error as typeof failure; }
      // No bound unit and no page content: the CLI reports only the generic rejection.
      expect(failure).toBeInstanceOf(Error);
      expect(failure?.unit).toBeUndefined();
      expect(failure?.message).not.toMatch(/\bde\b|private/);
      expect(written).toBe(HEADER);
    });

    it('selects the output from QUEST_WEB_OUTPUT', async () => {
      const { lines, trailer } = expected();
      process.env.QUEST_WEB_OUTPUT = 'ndjson-v1';
      try {
        expect((await project(input())).stdout).toBe(HEADER + lines.join('') + trailer);
      } finally {
        delete process.env.QUEST_WEB_OUTPUT;
      }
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
