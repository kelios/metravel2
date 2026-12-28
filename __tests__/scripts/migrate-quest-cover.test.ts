import fs from 'node:fs';
import path from 'node:path';
import {
  makeTempDir, removeDir, runNodeCli, startStubServer, StubServer, writeJsonFile,
} from './cli-test-utils';

const scriptsDir = path.resolve('scripts');
const png = 'iVBORw0KGgoAAAANSUhEUgAAAAMAAAACCAIAAAASFvFNAAAAC0lEQVR4nGNgwAQAABQAAX3+Hu4AAAAASUVORK5CYII=';
const quest = {
  quest_id: 'test-rink', title: 'Каток', storage_key: 'rink', steps: [],
  meta: { lat: 1, lng: 2, tags: ['history'], duration_min: 60, pet_friendly: false },
  city: { name: 'Бобруйск', lat: 1, lng: 2, country: 3 },
};

describe('quest publication cover', () => {
  let dir: string;
  let server: StubServer;
  let cli: string;
  const source = 'quests.json';
  beforeEach(async () => {
    dir = makeTempDir('quest-cover-publish-');
    const fixtureScripts = path.join(dir, 'scripts');
    fs.mkdirSync(fixtureScripts);
    fs.symlinkSync(path.join(scriptsDir, 'lib'), path.join(fixtureScripts, 'lib'), 'dir');
    cli = path.join(fixtureScripts, 'migrate-quest-from-file.js');
    fs.copyFileSync(path.join(scriptsDir, 'migrate-quest-from-file.js'), cli);
    writeJsonFile(path.join(dir, source), [quest]);
    server = await startStubServer(`
      const fs = require('node:fs');
      require('node:http').createServer(async (req, res) => {
        let data;
        if (req.method === 'POST') {
          fs.appendFileSync(__dirname + '/writes.txt', req.url + '\\n');
          if (req.url === '/api/quests/') {
            const form = await new Request('http://localhost', {
              method: 'POST', headers: req.headers, body: req, duplex: 'half',
            }).formData();
            const file = form.get('cover_image');
            const fields = Object.fromEntries(form);
            fields.cover_image = { name: file.name, type: file.type, data: Buffer.from(await file.arrayBuffer()).toString('base64') };
            fs.writeFileSync(__dirname + '/quest-post.json', JSON.stringify(fields));
          }
          data = {id: 42};
        } else if (req.url === '/api/quest-cities/') {
          data = [];
        } else if (req.url === '/api/quests/by-quest-id/existing/') {
          data = {id: 18, steps: []};
        } else {
          res.statusCode = 404;
          data = {};
        }
        res.end(JSON.stringify(data));
      }).listen(0, '127.0.0.1', function () { console.log('PORT=' + this.address().port); });
    `, dir);
  });
  afterEach(() => {
    server?.stop();
    removeDir(dir);
  });

  function apply() {
    return runNodeCli([cli, '--source-file', source, '--apply', '--api-url', server.origin], {}, { cwd: dir });
  }

  function writeCover() {
    const assetDir = path.join(dir, 'assets/quests/testRink');
    fs.mkdirSync(assetDir, { recursive: true });
    fs.writeFileSync(path.join(assetDir, 'cover.png'), Buffer.from(png, 'base64'));
  }

  it('creates the published quest with its raster and correctly encoded metadata in the first POST', () => {
    writeCover();
    expect(apply().status).toBe(0);
    expect(JSON.parse(fs.readFileSync(path.join(dir, 'quest-post.json'), 'utf8'))).toMatchObject({
      quest_id: quest.quest_id, title: quest.title, city: '42', status: '1', tags: '{"history":true}',
      duration_min: '60', pet_friendly: 'false', cover_image: { name: 'cover.png', type: 'image/png', data: png },
    });
  });

  it('rejects a missing cover anywhere in the batch before city or quest creation', () => {
    writeCover();
    writeJsonFile(path.join(dir, source), [quest, { ...quest, quest_id: 'other-rink' }]);
    const result = apply();
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('otherRink/cover.png');
    expect(fs.existsSync(path.join(dir, 'writes.txt'))).toBe(false);
  });

  it('accepts a content-only dry-run and leaves an existing published cover alone on apply', () => {
    expect(runNodeCli([cli, '--source-file', source, '--dry-run'], {}, { cwd: dir }).status).toBe(0);
    writeJsonFile(path.join(dir, source), [{ ...quest, quest_id: 'existing' }]);
    expect(apply().status).toBe(0);
    expect(fs.existsSync(path.join(dir, 'writes.txt'))).toBe(false);
  });

  it.each([
    ['empty poi_info field', { poi_info: { is_museum: true, opening_hours: ' ' } }, 'poi_info шага 2-museum: пустые поля opening_hours'],
    ['Python NEL-only opening_hours', { poi_info: { is_museum: true, opening_hours: '\u0085' } }, 'poi_info шага 2-museum: пустые поля opening_hours'],
    ['Python separator-only ticket_price', { poi_info: { is_museum: true, ticket_price: '\u001c\u001d\u001e\u001f' } }, 'poi_info шага 2-museum: пустые поля ticket_price'],
    ['too long poi_info field', { poi_info: { is_museum: true, ticket_price: 'я'.repeat(501) } }, 'poi_info шага 2-museum: длиннее 500 знаков ticket_price'],
    ['too long Unicode poi_info field', { poi_info: { is_museum: true, ticket_price: '🙂'.repeat(501) } }, 'poi_info шага 2-museum: длиннее 500 знаков ticket_price'],
    ['non-HTTP website', { poi_info: { is_museum: true, website: 'museum.by' } }, 'poi_info шага 2-museum: website должен быть адресом http(s)'],
    ['HTTP URL without a valid host', { poi_info: { is_museum: true, website: 'https://example..com' } }, 'poi_info шага 2-museum: website должен быть адресом http(s)'],
    ['malformed IPv4 website', { poi_info: { is_museum: true, website: 'http://256.0.0.1' } }, 'poi_info шага 2-museum: website должен быть адресом http(s)'],
    ['unknown point_role', { point_role: 'bonus' }, 'point_role шага 2-museum: недопустимое значение "bonus"'],
  ])('rejects a step with %s anywhere in the batch before city or quest creation', (_case, fields, message) => {
    writeCover();
    const step = { step_id: '2-museum', title: 'Музей', ...fields };
    writeJsonFile(path.join(dir, source), [quest, { ...quest, quest_id: 'existing', steps: [step] }]);
    const result = apply();
    expect(result.status).toBe(1);
    expect(result.stderr).toContain(message);
    expect(fs.existsSync(path.join(dir, 'writes.txt'))).toBe(false);
  });

  it('accepts Python-nonempty FEFF text and still rejects a later invalid role before any write', () => {
    writeCover();
    const valid = { step_id: '1-museum', title: 'Музей', poi_info: { is_museum: true, opening_hours: '\ufeff', ticket_price: '\ufeff' } };
    const invalid = { step_id: '2-museum', title: 'Музей', point_role: 'bonus' };
    writeJsonFile(path.join(dir, source), [{ ...quest, steps: [valid] }, { ...quest, quest_id: 'existing', steps: [invalid] }]);
    const result = apply();
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('point_role шага 2-museum: недопустимое значение "bonus"');
    expect(fs.existsSync(path.join(dir, 'writes.txt'))).toBe(false);
  });

  // #5265: пропущенное правило раньше уходило на прод как «любой ответ».
  const point = (step_id: string, answer_pattern: unknown) => ({ step_id, title: 'Точка', lat: 1, lng: 2, answer_pattern });
  const any = { type: 'any', value: '' };
  const posts = () => (fs.existsSync(path.join(dir, 'writes.txt')) ? fs.readFileSync(path.join(dir, 'writes.txt'), 'utf8') : '');

  it.each([
    ['нет правила', undefined, 'missing_or_unsupported_rule'],
    ['неизвестный тип', { type: 'regex', value: 'СЕКРЕТ' }, 'missing_or_unsupported_rule'],
    ['битое значение', { type: 'exact_any', value: '["СЕКРЕТ"' }, 'malformed_answer_rule'],
  ])('останавливает всю партию до первой записи, если у шага %s', (_case, rule, code) => {
    writeCover();
    writeJsonFile(path.join(dir, source), [quest, { ...quest, quest_id: 'existing', steps: [point('1-gate', any), point('2-tower', rule)] }]);
    const result = apply();
    expect(result.status).toBe(1);
    expect(result.stderr).toContain(`existing, шаг 2 (2-tower): editor quest source: ${code}`);
    expect(result.stdout + result.stderr).not.toContain('СЕКРЕТ');
    expect(posts()).toBe('');
  });

  it('правило вступления тоже обязательно: заливка его пишет', () => {
    const intro = { step_id: 'intro', title: 'Начало' };
    writeJsonFile(path.join(dir, source), [{ ...quest, quest_id: 'existing', intro }]);
    const result = apply();
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('existing, вступление: editor quest source: missing_or_unsupported_rule');
    expect(posts()).toBe('');
  });

  it('явное any проходит у шага и у вступления', () => {
    const intro = { step_id: 'intro', title: 'Начало', answer_pattern: any };
    writeJsonFile(path.join(dir, source), [{ ...quest, quest_id: 'existing', intro, steps: [point('1-gate', any)] }]);
    expect(apply().status).toBe(0);
    expect(posts()).toBe('/api/quest-steps/\n/api/quest-steps/\n');
  });
});
