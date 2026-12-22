import {
  normalize,
  buildAnswerChecker,
  fixMediaUrl,
  adaptStep,
  adaptFinale,
  adaptCity,
  adaptMeta,
  adaptBundle,
} from '@/utils/questAdapters';
import type { ApiQuestMeta, ApiQuestCity, ApiQuestBundle } from '@/api/quests';

const makeQuestMeta = (overrides: Partial<ApiQuestMeta> = {}): ApiQuestMeta => ({
  id: 1,
  quest_id: 'krakow-dragon',
  title: 'Тайна дракона',
  points: '100',
  city_id: 'krakow',
  city_name: 'Краков',
  lat: '50.06',
  lng: '19.94',
  duration_min: 60,
  difficulty: 'medium',
  tags: null,
  pet_friendly: false,
  cover_url: 'https://metravel.by/quest-cover/1/legacy-landscape.webp',
  rating_avg: null,
  rating_count: 0,
  user_rating: null,
  completions_count: 0,
  is_completed_by_me: false,
  first_completer: null,
  ...overrides,
});

describe('questAdapters', () => {
  describe('normalize', () => {
    it('lowercases and trims', () => {
      expect(normalize('  Hello World  ')).toBe('hello world');
    });

    it('removes punctuation', () => {
      expect(normalize('Привет, мир!')).toBe('привет мир');
    });

    it('replaces ё with е', () => {
      expect(normalize('ёлка')).toBe('елка');
    });

    it('folds Belarusian і/э and the preposition ад (#1927)', () => {
      expect(normalize('кафэ і магазіны')).toBe('кафе и магазины');
      expect(normalize('ад куль')).toBe('от куль');
    });

    it('collapses multiple spaces', () => {
      expect(normalize('a   b   c')).toBe('a b c');
    });
  });

  describe('buildAnswerChecker', () => {
    it('any: always returns true', () => {
      const check = buildAnswerChecker('any', '');
      expect(check('anything')).toBe(true);
      expect(check('')).toBe(true);
    });

    it('exact: matches normalized string', () => {
      const check = buildAnswerChecker('exact', 'дракон');
      expect(check('Дракон')).toBe(true);
      expect(check('  дракон  ')).toBe(true);
      expect(check('кот')).toBe(false);
    });

    it('exact: matches number as string', () => {
      const check = buildAnswerChecker('exact', '42');
      expect(check('42')).toBe(true);
    });

    it('exact_any: matches any of variants', () => {
      const check = buildAnswerChecker('exact_any', '["кот","собака"]');
      expect(check('Кот')).toBe(true);
      expect(check('собака')).toBe(true);
      expect(check('рыба')).toBe(false);
    });

    it('exact_any: returns false for invalid JSON', () => {
      const check = buildAnswerChecker('exact_any', 'not json');
      expect(check('anything')).toBe(false);
    });

    it('exact_any: returns false when value is JSON but not an array', () => {
      const check = buildAnswerChecker('exact_any', '{"a":1}');
      expect(check('anything')).toBe(false);
    });

    // Регресс аудита прода 06.08.2026: словарь брался как `v.toLowerCase()`, а
    // ввод — через `normalize()`, поэтому вариант с «ё»/дефисом/пунктуацией был
    // недостижим. 63 таких варианта были единственной формой ответа на шаге.
    it('exact_any: variants with ё, hyphens and punctuation stay reachable', () => {
      const check = buildAnswerChecker(
        'exact_any',
        '["красно-белый","тёмно-синий","в. и. ленин","1961–1989"]',
      );
      expect(check('красно-белый')).toBe(true);
      expect(check('краснобелый')).toBe(true);
      expect(check('Тёмно-синий')).toBe(true);
      expect(check('темно синий')).toBe(false);
      expect(check('В. И. Ленин')).toBe(true);
      expect(check('1961-1989')).toBe(true);
      expect(check('зелёный')).toBe(false);
    });

    it('exact_any: variant that normalizes to empty never matches empty input', () => {
      const check = buildAnswerChecker('exact_any', '["-","кот"]');
      expect(check('')).toBe(false);
      expect(check('   ')).toBe(false);
      expect(check('кот')).toBe(true);
    });

    it('exact: value with ё and hyphen stays reachable', () => {
      const check = buildAnswerChecker('exact', 'жёлто-синий');
      expect(check('жёлто-синий')).toBe(true);
      expect(check('желто-синий')).toBe(true);
      expect(check('желтосиний')).toBe(true);
      expect(check('синий')).toBe(false);
    });

    it('exact_any: fully Belarusian input matches the mixed dictionary (#1927)', () => {
      const shops = buildAnswerChecker(
        'exact_any',
        JSON.stringify(['кафе', 'магазіны', 'крамы', 'кафе и магазины', 'кафе и магазіны', 'крамы и магазіны']),
      );
      expect(shops('кафэ і магазіны')).toBe(true);
      expect(shops('крамы і магазіны')).toBe(true);
      expect(shops('квартиры')).toBe(false);

      const bullets = buildAnswerChecker(
        'exact_any',
        JSON.stringify(['пуля', 'пули', 'от пули', 'от пулі', 'куль']),
      );
      expect(bullets('ад куль')).toBe(true);
      expect(bullets('от снега')).toBe(false);
      expect(bullets('от 6')).toBe(false);
      expect(bullets('и 6')).toBe(false);
    });

    it('current steps 136 and 372 keep their plate-word and facade-detail answer contracts', () => {
      const fortress = require('@/scripts/brest-fortress-quest-data.js') as Array<{
        steps: Array<{ step_id: string; answer_pattern: { type: string; value: string } }>;
      }>;
      const soviet = require('@/scripts/gomel-soviet-quest-data.js') as Array<{
        steps: Array<{ step_id: string; answer_pattern: { type: string; value: string } }>;
      }>;
      const holmskie = fortress[0].steps.find((step) => step.step_id === 'holmskie')!;
      const shops = soviet[0].steps.find((step) => step.step_id === '5-dohodnye-doma')!;
      const plateWord = buildAnswerChecker(holmskie.answer_pattern.type, holmskie.answer_pattern.value);
      const shopCheck = buildAnswerChecker(shops.answer_pattern.type, shops.answer_pattern.value);

      // Шаг переписан 29.11 (845c3dd50): слово с доски «1941 июнь 22» у арки, а не счёт башен.
      expect(holmskie.answer_pattern.type).toBe('exact_any');
      expect(plateWord('штурмовой')).toBe(true);
      expect(plateWord('Штурмовой отряд')).toBe(true);
      expect(plateWord('штурмавы')).toBe(true);
      expect(plateWord('2')).toBe(false);
      expect(plateWord('пехотный')).toBe(false);
      expect(plateWord('')).toBe(false);
      // Шаг переписан 22.12 (#3940): деталь под крышей дома № 10, а не свободный ответ о витринах.
      expect(shops.answer_pattern.type).toBe('exact_any');
      ['ключи', 'На ключи', 'два ключа', 'на старые ключи'].forEach(answer => expect(shopCheck(answer)).toBe(true));
      ['', '   ', 'кафе и магазины', 'колёса', 'змеи'].forEach(answer => expect(shopCheck(answer)).toBe(false));
    });

    it('range: checks number in range', () => {
      const check = buildAnswerChecker('range', '{"min":10,"max":20}');
      expect(check('15')).toBe(true);
      expect(check('10')).toBe(true);
      expect(check('20')).toBe(true);
      expect(check('5')).toBe(false);
      expect(check('abc')).toBe(false);
    });

    it('range: returns false for invalid JSON', () => {
      const check = buildAnswerChecker('range', 'bad');
      expect(check('15')).toBe(false);
    });

    it('Polotsk Sofia accepts the handshake on the nameless shield in RU, BE and EN', () => {
      const quests = require('@/scripts/polotsk-ancient-quest-data.js') as Array<{
        steps: Array<{ step_id: string; answer_pattern: { type: string; value: string } }>;
      }>;
      const sofia = quests[0].steps.find((step) => step.step_id === 'sofia')!;
      const check = buildAnswerChecker(sofia.answer_pattern.type, sofia.answer_pattern.value);

      // Шаг переписан 22.12 (#3940): рисунок на крайнем щите у собора, а не счёт башен.
      expect(sofia.answer_pattern.type).toBe('exact_any');
      ['рукопожатие', 'Две руки', 'сцепленные руки', 'дзве рукі', 'поціск рук', 'handshake', 'two hands'].forEach((answer) =>
        expect({ answer, accepted: check(answer) }).toEqual({ answer, accepted: true }));
      ['', '2', 'два', 'крест', 'корона', 'Евфросиния'].forEach((answer) =>
        expect({ answer, accepted: check(answer) }).toEqual({ answer, accepted: false }));
    });

    it.each(['exact', 'exact_any'])('%s compares complete numeric values before text normalization', (type) => {
      const check = buildAnswerChecker(type, type === 'exact' ? '2' : '["2","крест"]');
      ['2', '02', 'два', 'две', 'two'].forEach((answer) => expect(check(answer)).toBe(true));
      ['2.5', '2abc', '-2', 'второй', 'два крест'].forEach((answer) => expect(check(answer)).toBe(false));
      expect(buildAnswerChecker(type, type === 'exact' ? '25' : '["25"]')('2.5')).toBe(false);
    });

    it('numeric words work in either direction without changing authored text answers', () => {
      expect(buildAnswerChecker('exact', 'два')('2')).toBe(true);
      expect(buildAnswerChecker('exact_any', '["два","крест"]')('2')).toBe(true);
      expect(buildAnswerChecker('exact_any', '["два","крест"]')('крест')).toBe(true);
      expect(buildAnswerChecker('exact', 'пять')('пятый')).toBe(false);
    });

    it('all numeric checkers reject partial numbers and retain their integer or decimal contract', () => {
      const integer = buildAnswerChecker('any_number', '');
      const approximate = buildAnswerChecker('approx', '{"target":2,"tolerance":0.1}');
      expect(integer('двадцать два')).toBe(true);
      expect(integer('2.5')).toBe(false);
      expect(integer('2abc')).toBe(false);
      expect(approximate('два')).toBe(true);
      expect(approximate('2,05')).toBe(true);
      expect(approximate('2abc')).toBe(false);
      expect(approximate('2.5')).toBe(false);
    });

    it('does not round fractional inputs into integer counts or treat unsafe numeric targets as text', () => {
      for (const type of ['exact', 'exact_any', 'range', 'any_number']) {
        const value = type === 'exact' ? '2' : type === 'exact_any' ? '["2"]' : type === 'range' ? '{"min":2,"max":2}' : '';
        const check = buildAnswerChecker(type, value);
        expect(check('2.0000000000000001')).toBe(false);
        expect(check('9007199254740990.5')).toBe(false);
      }
      expect(buildAnswerChecker('exact', '9007199254740993')('9007199254740993')).toBe(false);
      expect(buildAnswerChecker('exact_any', '["9007199254740993","крест"]')('9007199254740993')).toBe(false);
      expect(buildAnswerChecker('exact_any', '["9007199254740993","крест"]')('крест')).toBe(true);
    });

    it('preserves exact decimal quantities without conflating them with punctuation-stripped integers', () => {
      for (const [type, value] of [['exact', '2.5'], ['exact_any', '["2.5","крест"]']]) {
        const check = buildAnswerChecker(type, value);
        expect(check('2.5')).toBe(true);
        expect(check('2,5')).toBe(true);
        expect(check('25')).toBe(false);
        expect(check('двадцать пять')).toBe(false);
      }
      expect(buildAnswerChecker('range', '{"min":2,"max":3}')('2.5')).toBe(false);
    });

    it('any_text: checks minimum length', () => {
      const check = buildAnswerChecker('any_text', '{"min_length":3}');
      expect(check('abc')).toBe(true);
      expect(check('ab')).toBe(false);
    });

    it('any_text: defaults to length > 0', () => {
      const check = buildAnswerChecker('any_text', 'bad json');
      expect(check('x')).toBe(true);
      expect(check('  ')).toBe(false);
    });

    // Карточка шага по этому маркеру объясняет, что ответ свободный и сколько
    // символов нужно. Без него короткий текст получал «Неверный ответ», хотя
    // правильного варианта у шага нет вовсе.
    it('any_text: exposes the minimum length for the UI', () => {
      const check = buildAnswerChecker('any_text', '{"min_length":10}');
      expect(check._freeTextMinLength).toBe(10);
    });

    it('any_text: falls back to a 1 char minimum on broken value', () => {
      const check = buildAnswerChecker('any_text', 'bad json');
      expect(check._freeTextMinLength).toBe(1);
    });

    it('other answer types are not marked as free text', () => {
      expect(buildAnswerChecker('exact', '2014')._freeTextMinLength).toBeUndefined();
      expect(buildAnswerChecker('any', '')._freeTextMinLength).toBeUndefined();
    });

    it('any_number: checks if input is a number', () => {
      const check = buildAnswerChecker('any_number', '');
      expect(check('42')).toBe(true);
      expect(check('abc')).toBe(false);
    });

    it('approx: checks approximate match', () => {
      const check = buildAnswerChecker('approx', '{"target":50.5,"tolerance":0.5}');
      expect(check('50.3')).toBe(true);
      expect(check('51.5')).toBe(false);
    });

    it('unknown type: returns false', () => {
      const check = buildAnswerChecker('unknown_type', '');
      expect(check('anything')).toBe(false);
    });
  });

  describe('fixMediaUrl', () => {
    it('returns undefined for null/undefined/empty', () => {
      expect(fixMediaUrl(null)).toBeUndefined();
      expect(fixMediaUrl(undefined)).toBeUndefined();
      expect(fixMediaUrl('')).toBeUndefined();
    });

    it('returns normal URL as-is', () => {
      expect(fixMediaUrl('https://cdn.com/img.jpg')).toBe('https://cdn.com/img.jpg');
    });

    it('fixes double-host URL', () => {
      expect(fixMediaUrl('http://localhost:8000https://s3.aws.com/img.jpg')).toBe(
        'https://s3.aws.com/img.jpg',
      );
    });

    it('fixes malformed https://hosthttps://real-url shape from backend', () => {
      expect(fixMediaUrl('https://metravel.byhttps://cdn.example.com/video.mp4')).toBe(
        'https://cdn.example.com/video.mp4',
      );
    });

    it('does not alter valid urls that contain https in query params', () => {
      const url = 'https://metravel.by/media/video.mp4?next=https://example.com/watch';
      expect(fixMediaUrl(url)).toBe(url);
    });

    it('does not strip S3 signed parameters from already-valid URLs', () => {
      const signedUrl = 'https://metravelprod.s3.amazonaws.com/quests/5/poster/video.mp4?X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Credential=AKIAIOSFODNN7EXAMPLE%2F20260224%2Feu-north-1%2Fs3%2Faws4_request&X-Amz-Date=20260224T184046Z&X-Amz-Expires=3600&X-Amz-SignedHeaders=host&X-Amz-Signature=abc123';
      expect(fixMediaUrl(signedUrl)).toBe(signedUrl);
    });

    it('fixes double-host AND strips S3 signed params in one pass', () => {
      const brokenUrl = 'https://metravel.byhttps://metravelprod.s3.amazonaws.com/quests/5/video.mp4?X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Signature=abc123&X-Amz-Credential=test&X-Amz-Date=20260224T000000Z&X-Amz-Expires=3600&X-Amz-SignedHeaders=host';
      expect(fixMediaUrl(brokenUrl)).toBe('https://metravelprod.s3.amazonaws.com/quests/5/video.mp4');
    });
  });

  describe('adaptStep', () => {
    it('converts API step to frontend format', () => {
      const apiStep = {
        id: 1,
        step_id: 'step-1',
        title: 'Шаг 1',
        location: 'Площадь',
        story: 'История',
        task: 'Задание',
        hint: 'Подсказка',
        lat: '50.0617',
        lng: '19.9383',
        maps_url: 'https://maps.google.com',
        image_url: 'https://img.com/1.jpg',
        answer_type: 'exact',
        answer_value: 'дракон',
      };

      const result = adaptStep(apiStep as any);
      expect(result.id).toBe('step-1');
      expect(result.title).toBe('Шаг 1');
      expect(result.lat).toBeCloseTo(50.0617);
      expect(result.lng).toBeCloseTo(19.9383);
      expect(result.hint).toBe('Подсказка');
      expect(result.image).toBe('https://img.com/1.jpg');
      expect(typeof result.answer).toBe('function');
      expect(result.answer('Дракон')).toBe(true);
    });

    it('decodes numeric newline entities in visible quest copy only', () => {
      const result = adaptStep({
        id: 101,
        step_id: 'intro',
        title: 'Как пройти квест?',
        location: 'Начало приключения',
        story: 'Первый абзац.&#10;&#10;Второй абзац с &amp; внутри.',
        task: 'Шаг один.&#xA;Шаг два.',
        hint: 'Смотри вверх.&#13;&#10;Не спеши.',
        lat: 50.054,
        lng: 19.935,
        maps_url: 'https://maps.google.com',
        answer_pattern: { type: 'any', value: '' },
      });

      expect(result.story).toBe('Первый абзац.\n\nВторой абзац с &amp; внутри.');
      expect(result.task).toBe('Шаг один.\nШаг два.');
      expect(result.hint).toBe('Смотри вверх.\nНе спеши.');
    });

    it('does not throw when answer_pattern.value is a number (regression: quest with 0 steps)', () => {
      const apiStep = {
        id: 9,
        step_id: 'graf',
        title: 'Граф Паскевич',
        lat: 52.42,
        lng: 31.01,
        answer_pattern: { type: 'exact', value: 2 },
      };
      const result = adaptStep(apiStep as any);
      expect(typeof result.answer).toBe('function');
      expect(result.answer('2')).toBe(true);
      expect(result.answer('3')).toBe(false);
    });

    it('supports legacy string answer_pattern from backend serializer', () => {
      const result = adaptStep({
        id: 15,
        step_id: 'legacy-any',
        title: 'Legacy',
        location: 'Place',
        story: 'Story',
        task: 'Task',
        lat: 53.9,
        lng: 27.56,
        maps_url: 'https://maps.google.com',
        answer_pattern: '{"type":"exact","value":"дракон"}',
      });

      expect(result.answer('Дракон')).toBe(true);
      expect(result.answer('кот')).toBe(false);
    });

    it('treats textual answer patterns as text even when backend sends input_type=number', () => {
      const step = adaptStep({
        id: 10,
        step_id: 'point-1',
        title: 'Родник Барковщина',
        location: 'Родник',
        story: 'История',
        task: 'Попробуй и опиши: какой он, родник Барковщина?',
        lat: 55.191,
        lng: 28.614,
        maps_url: 'https://maps.google.com',
        answer_pattern: { type: 'any_text', value: '{"min_length":5}' },
        input_type: 'number',
      } as any);

      expect(step.inputType).toBe('text');
      expect(step.answer('холодная вода')).toBe(true);
    });

    it('keeps numeric keyboard for numeric answer patterns', () => {
      const step = adaptStep({
        id: 11,
        step_id: 'count',
        title: 'Сколько ключей',
        location: 'Родник',
        story: 'История',
        task: 'Введи число.',
        lat: 55.191,
        lng: 28.614,
        maps_url: 'https://maps.google.com',
        answer_pattern: { type: 'range', value: '{"min":2,"max":5}' },
        input_type: 'text',
      } as any);

      expect(step.inputType).toBe('number');
      expect(step.answer('3')).toBe(true);
      expect(step.answer('холодная вода')).toBe(false);
    });

    it('maps filled poi_info to frontend visitor info', () => {
      const step = adaptStep({
        id: 12,
        step_id: 'museum',
        title: 'Музей',
        location: 'Музей',
        story: 'История',
        task: 'Задание',
        lat: 50.061,
        lng: 19.938,
        maps_url: 'https://maps.google.com',
        answer_pattern: { type: 'any', value: '' },
        poi_info: {
          is_museum: true,
          opening_hours: '10:00-18:00',
          ticket_price: '20 PLN',
          website: 'https://museum.example',
        },
      } as any);

      expect(step.poiInfo).toEqual({
        isMuseum: true,
        openingHours: '10:00-18:00',
        ticketPrice: '20 PLN',
        website: 'https://museum.example',
      });
    });

    it('keeps only present poi_info optional fields', () => {
      const step = adaptStep({
        id: 13,
        step_id: 'partial',
        title: 'Место',
        location: 'Место',
        story: 'История',
        task: 'Задание',
        lat: 50.061,
        lng: 19.938,
        maps_url: 'https://maps.google.com',
        answer_pattern: { type: 'any', value: '' },
        poi_info: {
          is_museum: false,
          opening_hours: '  ',
          ticket_price: 'Бесплатно',
          website: null,
        },
      } as any);

      expect(step.poiInfo).toEqual({
        isMuseum: false,
        ticketPrice: 'Бесплатно',
      });
    });

    it('maps null poi_info to null visitor info', () => {
      const step = adaptStep({
        id: 14,
        step_id: 'plain',
        title: 'Место',
        location: 'Место',
        story: 'История',
        task: 'Задание',
        lat: 50.061,
        lng: 19.938,
        maps_url: 'https://maps.google.com',
        answer_pattern: { type: 'any', value: '' },
        poi_info: null,
      } as any);

      expect(step.poiInfo).toBeNull();
    });

    it('parses lat/lng from numbers', () => {
      const step = adaptStep({
        id: 2,
        title: 'T',
        location: 'L',
        story: 'S',
        task: 'T',
        lat: 51.5,
        lng: 20.1,
        answer_type: 'any',
        answer_value: '',
      } as any);
      expect(step.lat).toBe(51.5);
      expect(step.lng).toBe(20.1);
    });
  });

  describe('adaptFinale', () => {
    it('converts API finale', () => {
      const result = adaptFinale({
        text: 'Поздравляем!',
        video_url: 'https://cdn.com/video.mp4',
        poster_url: null,
      } as any);
      expect(result.text).toBe('Поздравляем!');
      expect(result.video).toBe('https://cdn.com/video.mp4');
      expect(result.poster).toBeUndefined();
    });
  });

  describe('adaptBundle step ordering', () => {
    const mkStep = (n: number, order: number) => ({
      id: n,
      step_id: `step-${n}`,
      title: `Шаг ${n}`,
      location: 'x',
      story: 'x',
      task: 'x',
      answer_pattern: { type: 'text', value: 'x' },
      lat: 50,
      lng: 20,
      maps_url: '',
      order,
    });

    it('sorts steps by `order` regardless of API array order', () => {
      const result = adaptBundle({
        id: 1,
        quest_id: 'q',
        title: 'Q',
        finale: { text: 'Финал', video_url: null, poster_url: null },
        city: { name: 'Брест', lat: '52.09', lng: '23.68' },
        steps: [mkStep(3, 3), mkStep(1, 1), mkStep(2, 2)],
      } as any);
      expect(result.steps.map((s) => s.id)).toEqual(['step-1', 'step-2', 'step-3']);
    });

    it('keeps steps without `order` after ordered ones, preserving their relative order', () => {
      const noOrderA = { ...mkStep(9, undefined as any), step_id: 'no-a' };
      const noOrderB = { ...mkStep(8, undefined as any), step_id: 'no-b' };
      const result = adaptBundle({
        id: 1,
        quest_id: 'q',
        title: 'Q',
        finale: { text: 'Финал', video_url: null, poster_url: null },
        city: { name: 'Брест', lat: '52.09', lng: '23.68' },
        steps: [noOrderA, mkStep(2, 2), noOrderB, mkStep(1, 1)],
      } as any);
      expect(result.steps.map((s) => s.id)).toEqual(['step-1', 'step-2', 'no-a', 'no-b']);
    });

    it('adapts the current production bundle shape with object intro and array steps', () => {
      const result = adaptBundle({
        id: 109,
        quest_id: 'vitebsk-teens-street-art-map',
        title: 'Город как галерея: код восьми стен',
        cover_url: 'https://metravel.by/quest-cover/quests/109/main/cover.png',
        storage_key: 'quest_vitebsk_teens_street_art_map_v1',
        rating_avg: 4.5,
        rating_count: 2,
        user_rating: 5,
        completions_count: 7,
        is_completed_by_me: true,
        first_completer: { id: 3, name: 'Анна', avatar: null },
        city: {
          id: 13,
          name: 'Витебск',
          lat: 55.1904,
          lng: 30.2049,
          country_code: 'by',
        },
        intro: {
          id: 1065,
          step_id: 'intro',
          title: 'Карта без подписей',
          location: 'Маршрут уличного искусства Витебска',
          story: 'Intro story',
          task: 'Начните маршрут.',
          hint: null,
          answer_pattern: { type: 'any', value: '' },
          lat: 55.193333,
          lng: 30.190798,
          geo_verify: { enabled: false, radius_m: 40 },
          poi_info: null,
          maps_url: 'https://maps.google.com/?q=55.1933329,30.1907976',
          image_url: null,
          input_type: 'text',
          order: 0,
          is_intro: true,
          country_code: 'by',
        },
        steps: [
          {
            id: 1066,
            step_id: '1-scale',
            title: 'Улика 1: масштаб',
            location: 'Большой мурал',
            story: 'Story',
            task: 'Какое животное стало главным образом?',
            hint: 'Морское млекопитающее.',
            answer_pattern: { type: 'exact_any', value: '["кит","кита"]' },
            lat: 55.193333,
            lng: 30.190798,
            geo_verify: { enabled: false, radius_m: 40 },
            poi_info: null,
            maps_url: 'https://maps.google.com/?q=55.1933329,30.1907976',
            image_url: null,
            input_type: 'text',
            order: 1,
            is_intro: false,
            country_code: 'by',
          },
        ],
        finale: { text: 'Финал', video_url: null, poster_url: null },
      });

      expect(result.questId).toBe('vitebsk-teens-street-art-map');
      expect(result.coverUrl).toBe('https://metravel.by/quest-cover/quests/109/main/cover.png');
      expect(result.city?.countryCode).toBe('BY');
      expect(result.intro?.id).toBe('intro');
      expect(result.steps).toHaveLength(1);
      expect(result.steps[0].answer('Кит')).toBe(true);
      expect(result.ratingAvg).toBe(4.5);
      expect(result.ratingCount).toBe(2);
      expect(result.userRating).toBe(5);
      expect(result.completionsCount).toBe(7);
      expect(result.isCompletedByMe).toBe(true);
      expect(result.firstCompleter?.name).toBe('Анна');
    });
  });

  describe('adaptCity', () => {
    it('keeps the canonical ID and sanitized legacy IDs for localized cities', () => {
      expect(adaptCity({
        id: 19, name: 'Homel', name_canonical: 'Гомель', lat: 52, lng: 31,
        legacy_ids: [92, 92, '11', -1, 0, null, 1.5, Number.NaN, Number.MAX_SAFE_INTEGER + 1],
      } as unknown as ApiQuestCity)).toMatchObject({
        id: 19, name: 'Homel', nameCanonical: 'Гомель', legacyIds: [92],
      });
      expect(adaptCity({ id: 1, name: 'Kraków', lat: 50, lng: 19 }).legacyIds).toEqual([]);
    });

    it('carries detail legacy IDs through the full bundle adapter', () => {
      const bundle = {
        id: 1, quest_id: 'grodno', title: 'Quest', steps: [], intro: null, storage_key: 'q',
        finale: { text: '', video_url: null, poster_url: null },
        city: { id: 11, name: 'Grodno', lat: 53, lng: 23, legacy_ids: [91] },
        content_locale: 'pl',
      } satisfies ApiQuestBundle;
      expect(adaptBundle(bundle)).toMatchObject({ contentLocale: 'pl', city: { id: 11, legacyIds: [91] } });
      const oldCity = { id: 11, name: 'Grodno', lat: 53, lng: 23 };
      expect(adaptBundle({ ...bundle, city: oldCity }).city?.legacyIds).toEqual([]);
    });

    it('converts API city with string coords', () => {
      const result = adaptCity({ name: 'Kraków', lat: '50.0617', lng: '19.9383' } as any);
      expect(result.name).toBe('Kraków');
      expect(result.lat).toBeCloseTo(50.0617);
      expect(result.lng).toBeCloseTo(19.9383);
    });

    // #1393: координатного фолбэка больше нет — таблица контуров стран (47 КБ)
    // ради него уезжала в стартовый граф маршрутов без квестов. На проде
    // `country_code` приходит у всех 139 квестов, поэтому фолбэк не срабатывал.
    it('normalizes backend country code and yields undefined when it is blank', () => {
      expect(adaptCity({ name: 'Kraków', lat: '50.0617', lng: '19.9383', country_code: ' pl ' } as any).countryCode)
        .toBe('PL');
      expect(adaptCity({ name: 'Kraków', lat: '50.0617', lng: '19.9383', country_code: '   ' } as any).countryCode)
        .toBeUndefined();
    });

    // #1938: из этого поля деталь квеста собирает canonical `/quests/<city_id>/<quest_id>`
    // — тот же адрес, что отдаёт SSR-рендер квеста и пишет `generate-sitemap.js`.
    // Непригодное значение обязано остаться пустым: с `id: 0` canonical увёл бы
    // индексацию на несуществующий `/quests/0/...` вместо сегмента из URL.
    it('keeps the numeric city id and drops values unusable as a URL segment', () => {
      const base = { name: 'Минск', lat: '53.9', lng: '27.56' };
      expect(adaptCity({ ...base, id: 4 } as any).id).toBe(4);
      expect(adaptCity({ ...base, id: '4' } as any).id).toBe(4);
      for (const id of [undefined, null, '', 0, -1, 'minsk']) {
        expect(adaptCity({ ...base, id } as any).id).toBeUndefined();
      }
    });
  });

  describe('adaptMeta', () => {
    it('keeps canonical and legacy city identity across locale and old DTOs', () => {
      expect(adaptMeta(makeQuestMeta({
        city_id: '19', city_name: 'Homel', city_name_canonical: 'Гомель', content_locale: 'pl',
        city_legacy_ids: [92, 92, '11', 0, -1, Number.NaN],
      } as unknown as Partial<ApiQuestMeta>))).toMatchObject({
        cityId: '19', cityLegacyIds: [92], cityName: 'Homel', contentLocale: 'pl',
      });
      expect(adaptMeta(makeQuestMeta()).cityLegacyIds).toEqual([]);
    });

    it('keeps a missing personal status unknown during identity refresh', () => {
      const identityPending: Partial<ApiQuestMeta> = makeQuestMeta({ completions_count: 1 });
      delete identityPending.is_completed_by_me;

      expect(adaptMeta(identityPending as ApiQuestMeta)).toMatchObject({
        isCompletedByMe: false,
        personalStatusUnavailable: true,
      });
    });

    it('converts API meta to frontend format', () => {
      const result = adaptMeta({
        quest_id: 'krakow-dragon',
        title: 'Тайна дракона',
        points: '100',
        city_id: 'krakow',
        lat: '50.06',
        lng: '19.94',
        duration_min: 60,
        difficulty: 'medium',
        tags: { history: true, walking: true, 'age-8-10': true },
        pet_friendly: true,
        cover_url: 'https://img.com/cover.jpg',
      } as any);

      expect(result.id).toBe('krakow-dragon');
      expect(result.title).toBe('Тайна дракона');
      expect(result.points).toBe(100);
      expect(result.tags).toEqual(['history', 'walking', 'age-8-10']);
      expect(result.ageCategory?.label).toBe('8-10 лет');
      expect(result.petFriendly).toBe(true);
      expect(result.cover).toBe('https://img.com/cover.jpg');
    });

    // Quest.tags is JSONField(default=list): quest 96 on prod carries a slug list,
    // which Object.keys read as indices '0'..'6' and lost its age and kids collection (#2814).
    it('reads the model-default list of tag slugs like the edited boolean map', () => {
      const { isQuestForChildrenOrTeens } = require('@/utils/questAudience');
      const slugs = ['kids', 'family', 'citywalk', 'sculpture', 'age-8-10', 'adult-required', 'public-walk'];
      const fromList = adaptMeta(makeQuestMeta({ quest_id: 'minsk-kids-bronze-friends', tags: slugs }));
      const fromMap = adaptMeta(makeQuestMeta({
        quest_id: 'minsk-kids-bronze-friends',
        tags: Object.fromEntries(slugs.map((tag) => [tag, true])),
      }));

      expect(fromList.tags).toEqual(slugs);
      expect(fromList.ageCategory?.label).toBe('8-10 лет');
      expect(isQuestForChildrenOrTeens(fromList.tags)).toBe(true);
      expect(fromMap.tags).toEqual(fromList.tags);
      expect(adaptMeta(makeQuestMeta({ tags: [] })).tags).toEqual([]);
      expect(adaptMeta(makeQuestMeta({ tags: null })).tags).toBeUndefined();
      expect(adaptMeta(makeQuestMeta({ tags: ['kids', 5] as any })).tags).toEqual([]);
    });

    it('keeps a switched-off map tag out of meta.tags, so a {loop: false} quest is not a loop (#3341)', () => {
      const { isLoopQuest } = require('@/utils/questAudience');
      const meta = adaptMeta(makeQuestMeta({ tags: { walking: true, loop: false } }));

      expect(meta.tags).toEqual(['walking']);
      expect(isLoopQuest(meta.tags)).toBe(false);
      expect(isLoopQuest(adaptMeta(makeQuestMeta({ tags: { loop: true } })).tags)).toBe(true);
    });

    it('carries the API city alias, so landings built from adapted meta skip the heuristic (#2212)', () => {
      const { buildQuestCityAliasMap, resolveQuestCitySegment } = require('@/utils/questCityAlias');
      // Эвристика по одному квесту читала бы `veliky`; бэкенд публикует полный alias.
      const quest = adaptMeta(makeQuestMeta({
        quest_id: 'veliky-sadko',
        city_id: '184',
        city_name: 'Великий Новгород',
        city_alias: 'veliky-novgorod',
      }));

      expect(quest.cityAlias).toBe('veliky-novgorod');
      expect(buildQuestCityAliasMap([quest]).get('184')).toBe('veliky-novgorod');
      expect(resolveQuestCitySegment('veliky-novgorod', [quest])).toMatchObject({ cityId: '184' });

      const legacy = adaptMeta(makeQuestMeta({ quest_id: 'veliky-sadko', city_id: '184', city_name: 'Великий Новгород' }));
      expect(legacy.cityAlias).toBeUndefined();
      expect(buildQuestCityAliasMap([legacy]).get('184')).toBe('veliky');
    });

    it('normalizes backend country code and yields undefined when it is blank', () => {
      expect(adaptMeta({
        quest_id: 'krakow-dragon',
        title: 'Тайна дракона',
        points: '100',
        city_id: 'krakow',
        lat: '50.06',
        lng: '19.94',
        country_code: ' pl ',
      } as any).countryCode).toBe('PL');

      expect(adaptMeta({
        quest_id: 'krakow-dragon',
        title: 'Тайна дракона',
        points: '100',
        city_id: 'krakow',
        lat: '50.06',
        lng: '19.94',
        country_code: '   ',
      } as any).countryCode).toBeUndefined();
    });

    it('handles missing optional fields', () => {
      const result = adaptMeta({
        quest_id: 'q1',
        title: 'Q',
        points: 0,
        city_id: 'c',
        lat: 0,
        lng: 0,
      } as any);
      expect(result.durationMin).toBeUndefined();
      expect(result.difficulty).toBeUndefined();
      expect(result.tags).toBeUndefined();
    });

    it('prefers the normalized square manifest and its canonical srcset over legacy variants', () => {
      const originalApiUrl = process.env.EXPO_PUBLIC_API_URL;
      process.env.EXPO_PUBLIC_API_URL = 'https://metravel.by/api';

      try {
        const result = adaptMeta(makeQuestMeta({
          media: {
            cover: {
              id: 11,
              src_square: ' /quest-cover/1/square-main.webp ',
              srcset_square: [
                '/quest-cover/1/square-160.webp 160w',
                '/quest-cover/1/square-320.webp 320w',
              ].join(', '),
              sizes_hint_square: ' 132px ',
              variants: {
                square_160: '/quest-cover/1/legacy-square-160.webp',
                square_320: '/quest-cover/1/legacy-square-320.webp',
              },
            },
          },
        }));

        expect(result.cover).toBe('https://metravel.by/quest-cover/1/legacy-landscape.webp');
        expect(result.squareCoverWebResponsiveSource).toEqual({
          src: 'https://metravel.by/quest-cover/1/square-main.webp',
          srcSet: [
            'https://metravel.by/quest-cover/1/square-160.webp 160w',
            'https://metravel.by/quest-cover/1/square-320.webp 320w',
          ].join(', '),
          sizes: '132px',
        });
      } finally {
        process.env.EXPO_PUBLIC_API_URL = originalApiUrl;
      }
    });

    it('builds the square 160/320 ladder from variants when top-level square fields are null', () => {
      const originalApiUrl = process.env.EXPO_PUBLIC_API_URL;
      process.env.EXPO_PUBLIC_API_URL = 'https://metravel.by/api';

      try {
        const result = adaptMeta(makeQuestMeta({
          media: {
            cover: {
              id: 12,
              src_square: null,
              srcset_square: null,
              sizes_hint_square: null,
              variants: {
                square_160: '/quest-cover/1/square-160.webp',
                square_320: '/quest-cover/1/square-320.webp',
              },
            },
          },
        }));

        expect(result.squareCoverWebResponsiveSource).toEqual({
          src: 'https://metravel.by/quest-cover/1/square-320.webp',
          srcSet: [
            'https://metravel.by/quest-cover/1/square-160.webp 160w',
            'https://metravel.by/quest-cover/1/square-320.webp 320w',
          ].join(', '),
        });
      } finally {
        process.env.EXPO_PUBLIC_API_URL = originalApiUrl;
      }
    });

    it('keeps the legacy cover fallback and omits webResponsiveSource while square fields are null', () => {
      const result = adaptMeta(makeQuestMeta({
        media: {
          cover: {
            id: 13,
            src_square: null,
            srcset_square: null,
            sizes_hint_square: null,
            variants: {
              square_160: null,
              square_320: null,
            },
          },
        },
      }));

      expect(result.cover).toBe('https://metravel.by/quest-cover/1/legacy-landscape.webp');
      expect(result.squareCoverWebResponsiveSource).toBeUndefined();
    });

    it('reads square fields from the compact catalog payload used by the finale rail', () => {
      const originalApiUrl = process.env.EXPO_PUBLIC_API_URL;
      process.env.EXPO_PUBLIC_API_URL = 'https://metravel.by/api';

      try {
        const result = adaptMeta(makeQuestMeta({
          media: {
            cover: {
              aspect_ratio: 1.5,
              width: 1200,
              height: 800,
              src: '/quest-cover/1/legacy-landscape.webp',
              src_square: '/quest-cover/1/square-320.webp',
              srcset_square: [
                '/quest-cover/1/square-160.webp 160w',
                '/quest-cover/1/square-320.webp 320w',
              ].join(', '),
              sizes_hint_square: '132px',
              variants: {
                square_160: '/quest-cover/1/square-160.webp',
                square_320: '/quest-cover/1/square-320.webp',
              },
            },
          },
        }));

        expect(result.cover).toBe('https://metravel.by/quest-cover/1/legacy-landscape.webp');
        expect(result.squareCoverWebResponsiveSource).toEqual({
          src: 'https://metravel.by/quest-cover/1/square-320.webp',
          srcSet: [
            'https://metravel.by/quest-cover/1/square-160.webp 160w',
            'https://metravel.by/quest-cover/1/square-320.webp 320w',
          ].join(', '),
          sizes: '132px',
        });
      } finally {
        process.env.EXPO_PUBLIC_API_URL = originalApiUrl;
      }
    });

    it('rewrites a private first-completer avatar through the public API origin', () => {
      const originalApiUrl = process.env.EXPO_PUBLIC_API_URL;
      process.env.EXPO_PUBLIC_API_URL = 'https://metravel.by/api';

      try {
        const result = adaptMeta({
          quest_id: 'q1',
          title: 'Q',
          points: 0,
          city_id: 'c',
          lat: 0,
          lng: 0,
          first_completer: {
            id: 75,
            name: 'Pioneer',
            avatar: 'http://192.168.50.36/avatar/profile/75/avatar/example.webp',
          },
        } as any);

        expect(result.firstCompleter?.avatar).toBe(
          'https://metravel.by/avatar/profile/75/avatar/example.webp',
        );
      } finally {
        process.env.EXPO_PUBLIC_API_URL = originalApiUrl;
      }
    });
  });
});

describe('adaptStep numeric pk (#1579)', () => {
  const baseApiStep = {
    id: 903,
    step_id: 'minsk-cmok-3',
    title: 'Точка',
    location: 'Улица',
    story: 'История',
    task: 'Задание',
    lat: 53.9,
    lng: 27.56,
    maps_url: 'https://maps.example/1',
  };

  it('carries the backend pk alongside the string step id', () => {
    const step = adaptStep(baseApiStep as any);
    // В UI шаг адресуется строкой, а эндпоинт отметки точки — только по pk.
    expect(step.id).toBe('minsk-cmok-3');
    expect(step.numericId).toBe(903);
  });

  it('leaves numericId undefined when the payload carries no numeric pk', () => {
    const step = adaptStep({ ...baseApiStep, id: 'minsk-cmok-3' } as any);
    expect(step.numericId).toBeUndefined();
  });
});

describe('public quest input (#4238)', () => {
  const base = { id: 21, step_id: 'stop', title: '', task: '', story: '', location: '', lat: 1, lng: 1, maps_url: '' };

  it('fails closed without a rule and gives public metadata priority over a stale key', () => {
    for (const step of [
      adaptStep(base),
      adaptStep({ ...base, answer_input: { mode: 'checked' }, input_type: 'number',
        answer_pattern: { type: 'exact', value: '42' } }),
      adaptStep({ ...base, answer_input: { mode: 'checked' }, answer_type: 'any' }),
    ]) {
      expect(step.answerInput).toEqual({ mode: 'checked' });
      expect(step.answer('42')).toBe(false);
      expect(step.answerDisplay).toBeUndefined();
      expect(step.id).toBe('stop');
      expect(step.numericId).toBe(21);
    }
  });

  it.each(['ru', 'be', 'uk', 'pl', 'en'])('keeps form metadata without a solution in %s', locale => {
    for (const mode of ['any', 'any_text', 'any_number', 'checked'] as const) {
      const step = adaptStep({ ...base, input_type: 'number', answer_input: { mode, min_length: 5 } }, locale);
      expect(step.contentLocale).toBe(locale);
      expect(step.answerInput?.mode).toBe(mode);
      if (mode === 'any_text') expect(step.answerInput?.min_length).toBe(5);
      expect(step.inputType).toBe(mode === 'any_text' ? 'text' : 'number');
      expect(step.answer('12345')).toBe(false);
    }
  });
});
