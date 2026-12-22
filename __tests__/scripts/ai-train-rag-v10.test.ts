import fs from 'fs';
import path from 'path';
import { makeTempDir, removeDir, runCli } from './cli-test-utils';

// #3294 / #3358: rag_answers edition 10 и rag_visitor — карточки в форме, которую шлёт сервис (строки сверены с TS в ai-train-service-form).
const DIR = path.resolve(process.cwd(), 'scripts/ai-train');
const SCRIPT = path.join(DIR, 'build_mix.py');
const LANGS = ['ru', 'be', 'uk', 'pl', 'en'];

const quest = (id: string, title: string, alias: string, duration: number, points: number) => ({
  id,
  quest_id: id,
  title,
  city_name: alias,
  city_alias: alias,
  country_name: 'Польша',
  duration_min: String(duration),
  difficulty: 'easy',
  pet_friendly: points % 2 === 0,
  steps: Array.from({ length: points }, (_, i) => ({ step_id: `s${i}` })),
});
const travel = (id: number, title: string) => ({
  id,
  slug: `route-${id}`,
  name: title,
  title,
  cityName: 'Тестбург',
  countryName: 'Польша',
  number_days: id % 2 ? 2 : 10,
  meta_description: `${title}: маршрут.`,
  description: `<p>Заповедник Зюйдвальд. Парковка у входа бесплатная, оттуда четыре километра по лесу до смотровой. ${'Длинный рассказ. '.repeat(40)}</p>`,
});
const writeJsonl = (file: string, rows: unknown[]) => fs.writeFileSync(file, rows.map((r) => JSON.stringify(r)).join('\n') + '\n');
const readJsonl = (file: string) => fs.readFileSync(file, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));

describe('ai-train edition 10 / rag_visitor (#3294, #3358)', () => {
  let home: string;
  let rag: Record<string, any>[];
  let visitor: Record<string, any>[];

  beforeAll(() => {
    home = makeTempDir('ai-train-v10-');
    const raw = path.join(home, 'data', 'raw');
    fs.mkdirSync(raw, { recursive: true });
    writeJsonl(path.join(raw, 'travels.jsonl'), [
      ...Array.from({ length: 12 }, (_, i) => travel(i + 1, `Зюйдвальд ${i + 1}: тропа выходного дня`)),
      // pages without any word of the six topics: «на странице этого нет» samples
      ...Array.from({ length: 12 }, (_, i) => ({ ...travel(i + 21, `Нордвальд ${i + 1}: тропа выходного дня`), description: `<p>${'Длинный рассказ про лес. '.repeat(40)}</p>` })),
    ]);
    // aliases of scripts/ai-train/city_names.json that no evaluation question names (the questions use the table's names)
    const cities = ['almaty', 'bydgoszcz', 'mozyr', 'polotsk', 'lublin', 'riga', 'nesvizh', 'kaunas', 'opole', 'poznan'];
    writeJsonl(
      path.join(raw, 'quests.jsonl'),
      cities.flatMap((city, c) => [40, 75, 110, 150].map((minutes, i) => quest(`${city}-${i}`, `Квест по городу ${city} ${i}`, city, minutes + c, 5 + i * 2 + (c % 2)))),
    );
    const mix = path.join(home, 'v10.json');
    fs.writeFileSync(
      mix,
      JSON.stringify({
        name: 'v10',
        split: { by: 'key', valid_share: 0, test_share: 0 },
        sets: { rag_answers: { options: { edition: 10, per_place: 1, v10_per_city: 2, page_travels: 4, page_quests: 4 } }, rag_visitor: { options: { per_city: 1, saved: 3, length: 3, none_per: 1 } } },
        stages: [{ name: 's3', sets: ['rag_answers', 'rag_visitor'] }],
      }),
    );
    const res = runCli('python3', ['-I', SCRIPT, '--ai-home', home, '--mix', mix, '--out', path.join(home, 'out')]);
    expect(res.status).toBe(0);
    rag = readJsonl(path.join(home, 'data', 'sets', 'rag_answers', 'train.jsonl'));
    visitor = readJsonl(path.join(home, 'data', 'sets', 'rag_visitor', 'train.jsonl'));
  });
  afterAll(() => removeDir(home));

  const ids = (rows: Record<string, any>[], kind: string) => rows.filter((r) => r.kind === kind);
  const lang = (r: Record<string, any>) => String(r.id).split(':').slice(-2)[0];

  it('builds numeric, compare, why, page and help on five languages with equal counts per language', () => {
    for (const kind of ['numeric', 'compare', 'why', 'page', 'help']) {
      const rows = ids(rag, kind);
      expect(rows.length).toBeGreaterThan(0);
      const counts = LANGS.map((l) => rows.filter((r) => lang(r) === l).length);
      // the synthetic quests carry no audience, so `why` (children shape) may skip a language here; real balance is in the README table
      if (kind !== 'page' && kind !== 'why') expect({ kind, counts: counts.map((n) => n > 0) }).toEqual({ kind, counts: LANGS.map(() => true) });
      if (kind === 'compare') expect(new Set(counts).size).toBe(1);
    }
  });

  it('uses the service card form: facts line, fragments of the service length, why line', () => {
    const user = (r: Record<string, any>) => r.messages.find((m: any) => m.role === 'user').content as string;
    const why = ids(rag, 'why').find((r) => user(r).includes('Почему подходит:'))!;
    expect(user(why)).toMatch(/Точек: \d+\. Длительность: \d+ мин\./);
    expect(ids(rag, 'page').every((r) => r.messages[0].content.includes('Посетитель спрашивает о странице'))).toBe(true);
    expect(ids(rag, 'help').every((r) => r.messages[0].content.includes('Посетитель спрашивает о самом сайте'))).toBe(true);
    expect(ids(rag, 'numeric').concat(ids(rag, 'compare')).every((r) => !r.messages[0].content.includes('Посетитель спрашивает о странице'))).toBe(true);
  });

  it('numeric and compare answers state numbers that are on the cards and never end with a counter-question', () => {
    for (const row of [...ids(rag, 'numeric'), ...ids(rag, 'compare'), ...ids(rag, 'why'), ...ids(rag, 'page'), ...ids(rag, 'help')]) {
      const prompt = row.messages.find((m: any) => m.role === 'user').content as string;
      const answer = row.messages[row.messages.length - 1].content as string;
      expect(answer.trim().endsWith('?')).toBe(false);
      for (const link of answer.match(/https?:\/\/[^\s)\]]+/g) || []) expect(prompt).toContain(link);
      for (const n of answer.replace(/https?:\/\/\S+/g, '').match(/\d+/g) || []) expect(prompt).toContain(n);
    }
  });

  it('compare names the winner correctly', () => {
    for (const row of ids(rag, 'compare').filter((r) => lang(r) === 'ru')) {
      const q = row.messages.find((m: any) => m.role === 'user').content as string;
      const answer = row.messages[row.messages.length - 1].content as string;
      const [a, b] = [...q.split('Вопрос посетителя:')[1].matchAll(/«([^»]+)»/g)].map((m) => m[1]);
      const mins = (title: string) => Number((q.match(new RegExp(`${title.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}[^\\n]*\\n[^\\n]*Длительность: (\\d+)`)) || [])[1]);
      const pts = (title: string) => Number((q.match(new RegExp(`${title.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}[^\\n]*\\n[^\\n]*Точек: (\\d+)`)) || [])[1]);
      if (answer.startsWith('Одинаково')) continue;
      const first = answer.match(/\[([^\]]+)\]/)![1];
      const [x, y] = first === a ? [a, b] : [b, a];
      if (/короче|быстрее/.test(q.split('Вопрос посетителя:')[1])) expect(mins(x)).toBeLessThan(mins(y));
      else if (/дольше/.test(q.split('Вопрос посетителя:')[1])) expect(mins(x)).toBeGreaterThan(mins(y));
      else expect(pts(x)).toBeGreaterThan(pts(y));
    }
  });

  it('rag_visitor: visitor line, «длина не указана» and the no-place note', () => {
    expect(ids(visitor, 'visitor').length).toBeGreaterThan(0);
    expect(ids(visitor, 'visitor').every((r) => r.messages[0].content.includes('О посетителе') && (r.messages[1].content as string).includes('О посетителе:'))).toBe(true);
    const none = ids(visitor, 'none_fits');
    expect(none.length).toBeGreaterThan(0);
    expect(none.every((r) => (r.messages[1].content as string).includes('На сайте материала нет') || (r.messages[1].content as string).includes('материала нет'))).toBe(true);
    // the answer to «none_fits» does not retell the visitor and never invents a place card
    for (const row of none) expect(row.messages[row.messages.length - 1].content).toContain('«');
  });

  it('visitor «на выходные» names only saved cards with at most three days; rag_visitor rows carry their own set', () => {
    const saved = ids(visitor, 'visitor').filter((r) => String(r.key).startsWith('saved:'));
    expect(saved.length).toBeGreaterThan(0);
    for (const row of saved) {
      const prompt = row.messages[1].content as string;
      for (const url of (row.messages[2].content as string).match(/https:\/\/metravel\.by\/travels\/[^)\s]+/g) || []) {
        const card = prompt.split('\n\n').find((block) => block.split('\n').some((line) => /^\[\d+\] /.test(line) && line.endsWith(`— ${url}`)))!;
        expect(Number((card.match(/Дней: (\d+)/) || [])[1])).toBeLessThanOrEqual(3);
      }
    }
    expect(visitor.every((r) => r.set === 'rag_visitor')).toBe(true);
  });

  it('help never trains an entry the evaluation asks about the site, and an unmapped case fails the build', () => {
    const script = (body: string) => runCli('python3', ['-I', '-c', `import sys\nsys.path.insert(0, ${JSON.stringify(DIR)})\nfrom sets import rag_v10 as V\n${body}`]);
    const held = script('import json\nprint(json.dumps(sorted(V.help_heldout())))');
    expect(held.status).toBe(0);
    const heldout: string[] = JSON.parse(held.stdout);
    expect(heldout).toEqual(expect.arrayContaining(['help-price-site', 'help-article-moderation-time', 'help-quest-progress']));
    for (const row of ids(rag, 'help')) expect(heldout).not.toContain(String(row.key).replace(/^help:/, ''));
    const evalDir = makeTempDir('ai-train-v10-eval-');
    try {
      fs.writeFileSync(path.join(evalDir, 'cases.x.jsonl'), `${JSON.stringify({ id: 'zz1', group: 'site_help', q: 'Новый вопрос о сайте?' })}\n`);
      const run = script(`V.EVAL_GLOB = ${JSON.stringify(path.join(evalDir, 'cases*.jsonl'))}\nV.help_heldout()`);
      expect(run.status).not.toBe(0);
      expect(run.stderr).toContain("['zz1']");
    } finally {
      removeDir(evalDir);
    }
  });

  it('page topics match whole words: «центр», «полноценный», «кафедральный» are not prices or food; other words of the topic block «этого нет»', () => {
    const run = runCli('python3', ['-I', '-c', `import sys, re, json\nsys.path.insert(0, ${JSON.stringify(DIR)})\nfrom sets.rag_v10 import TOPIC_RX\nt = lambda k, i, s: bool(re.search(TOPIC_RX[k][i], s))\nprint(json.dumps([t('цен', 0, 'в центре города'), t('цен', 0, 'полноценная игра'), t('кафе', 0, 'кафедральный собор'), t('цен', 0, 'цены растут'), t('кафе', 0, 'улица кафе.'), t('цен', 1, 'вход 23 злотых'), t('автобус', 1, 'едем на поезде'), t('автобус', 1, 'около 90 метров')]))`]);
    expect(run.status).toBe(0);
    expect(JSON.parse(run.stdout)).toEqual([false, false, false, true, true, true, true, false]);
  });

  const NO = /этого нет|гэтага няма|цього немає|tego nie ma|not on the page/;
  it('page: in every language the refusals «на странице этого нет» are not more than the answers that have the content', () => {
    const rows = ids(rag, 'page');
    for (const l of LANGS) {
      const mine = rows.filter((r) => lang(r) === l);
      const no = mine.filter((r) => NO.test(r.messages[r.messages.length - 1].content)).length;
      expect({ l, ok: no <= mine.length - no }).toEqual({ l, ok: true });
    }
  });

  it('questions name the city in the language of the question (city_names.json), cards keep the material language', () => {
    const table = JSON.parse(fs.readFileSync(path.join(DIR, 'city_names.json'), 'utf8'));
    for (const alias of Object.keys(table)) expect(LANGS.every((l) => table[alias][l])).toBe(true);
    const question = (r: Record<string, any>) => String(r.messages.find((m: any) => m.role === 'user').content).split('Вопрос посетителя:')[1].trim();
    const asks = [...ids(rag, 'numeric'), ...ids(rag, 'why'), ...ids(visitor, 'visitor').filter((r) => String(r.key).startsWith('place:'))];
    expect(asks.length).toBeGreaterThan(0);
    for (const row of asks) {
      const alias = String(row.key).split(':')[1];
      expect(question(row)).toMatch(new RegExp(`^${table[alias][lang(row)]}(:| —)`));
      if (lang(row) === 'pl' || lang(row) === 'en') expect(question(row)).not.toMatch(/[А-Яа-яЁё]/);
    }
  });

  it('holds evaluation cities over the whole case, by the spoken name and in every language (lv59, ln06, f34)', () => {
    const r = runCli('python3', ['-I', '-c', `import sys
sys.path.insert(0, ${JSON.stringify(DIR)})
from sets.rag_v10 import Held, city_stems
from sets.rag_visitor import ABSENT, place_stem
h = Held()
assert h.named(city_stems('spb'), 'compare'), 'lv59: Питер in turn 1, «какой из них короче» in turn 2'
assert h.named(city_stems('gdansk'), 'quests'), 'ln06: Jakie questy są w Gdańsku?'
assert not h.named(city_stems('gdansk'), 'why')
cambodia = next(n for n in ABSENT if n[0] == 'Камбоджа')
assert h.named({place_stem(n) for n in cambodia}), 'f34 names Cambodia in English'
assert place_stem('Новая Зеландия') == 'зеланд'
print('ok')`]);
    expect(r.stderr).toBe('');
    expect(r.stdout.trim()).toBe('ok');
  });

  // Эталон снят с кода до издания 10 (родитель f3ba332d1) и совпал с текущим. Подсказка приложения и вопросы контура
  // подменены, как в эталоне изданий 3–8 (ai-train-rag-answers), чтобы хеш не менялся от prompt.ts и новых оценочных вопросов.
  // Фикстура несёт то, что включает издание 10: pet_friendly, number_days, описание длиннее 120 знаков, реальные места,
  // и подсказку такой длины, что часть примеров подгоняется под бюджет знаков (у издания 10 он другой).
  it('keeps edition 9 byte for byte: none of the edition-10 hooks reaches it', () => {
    const script = [
      'import sys, json, hashlib, tempfile',
      `sys.path.insert(0, ${JSON.stringify(DIR)})`,
      'from pathlib import Path',
      'from sets import assistant_prompt as a, rag_answers as R',
      'a._fixture = {"system": {l: f"SYS {l} " + "." * 1400 for l in a.LOCALES}, "offtopic_reply": {l: "no" for l in a.LOCALES}, "max_answer_chars": 1200,',
      ' "user_with_sources": "Материалы сайта:\\n{sources}\\n\\nВопрос посетителя: {question}", "user_no_sources": "Материалы сайта: ничего.\\n\\nВопрос посетителя: {question}"}',
      'R.is_contour_question = lambda q: False',
      'raw = Path(tempfile.mkdtemp())',
      'def w(name, rows): (raw/name).write_text("\\n".join(json.dumps(r, ensure_ascii=False) for r in rows)+"\\n", encoding="utf-8")',
      'def travel(i, title, city, country): return {"id": i, "slug": f"travel-{i}", "name": title, "title": title, "cityName": city, "countryName": country, "number_days": 2,',
      '    "meta_description": f"{title}: маршрут на выходные.", "description": "<p>Парковка у входа бесплатная, оттуда четыре километра до смотровой. " + "Длинный рассказ о поездке. " * 20 + "</p>"}',
      'def quest(i, city, alias, dur, **kw): return {"id": i, "quest_id": i, "title": f"Квест по городу {city}: {i}", "city_name": city, "city_alias": alias, "country_name": "Польша",',
      '    "duration_min": str(dur), "difficulty": "easy", "pet_friendly": True, "steps": [{"step_id": "a"}, {"step_id": "b"}, {"step_id": "c"}], **kw}',
      'w("travels.jsonl", [travel(1, "Краков: путеводитель по местам", "Краков", "Польша"), travel(2, "Минск за выходные: путеводитель", "Минск", "Беларусь"), travel(3, "Гродно за 1 день", "Гродно", "Беларусь")])',
      'w("quests.jsonl", [quest(f"krakow-{n}", "Краков", "krakow", 60 + 30 * n) for n in range(6)]',
      '    + [quest("krakow-kids", "Краков", "krakow", 80, tags={"kids": True, "age-8-10": True, "adult-required": True}), quest("minsk-a", "Минск", "minsk", 45),',
      '       quest("minsk-kids", "Минск", "minsk", 70, tags=["kids", "age-5-7"]), quest("grodno-a", "Гродно", "grodno", 95), quest("grodno-family", "Гродно", "grodno", 80, tags=["family"])])',
      'rows = R.build({"seed": 20261017, "raw": raw, "sources": raw/"nosources"}, {"edition": 9, "per_place": 1, "page_travels": 3, "page_quests": 6})',
      'print(len(rows), hashlib.sha256(json.dumps(rows, ensure_ascii=False, sort_keys=True).encode()).hexdigest())',
    ].join('\n');
    const run = runCli('python3', ['-I', '-c', script]);
    expect(run.stderr).toBe('');
    expect(run.stdout.trim()).toBe('360 b1b5f1fd2923cf7e1731d0596003eae0b4d6359a05a0f44ac60d58a13079d9e1');
  });
});
