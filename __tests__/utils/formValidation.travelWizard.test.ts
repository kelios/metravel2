import {
  validateStep,
  getModerationErrors,
  validateName,
  validateDescription,
  validateCountries,
  validateCategories,
  validateMarkers,
  validateYear,
  validateDays,
  validatePeople,
  validateYouTubeLink,
  validateTravelForm,
  getFieldError,
  getModerationIssues,
} from '@/utils/formValidation';

describe('travel wizard validation', () => {
  describe('validateStep', () => {
    it('step 1: requires name only (navigation gate)', () => {
      const base = {
        name: 'Test trip',
        description: 'X'.repeat(60),
        countries: ['BY'],
        categories: ['city'],
      };

      const ok = validateStep(1, base as any);
      expect(ok.isValid).toBe(true);

      const noName = validateStep(1, { ...base, name: '' } as any);
      expect(noName.isValid).toBe(false);
      expect(noName.errors.some(e => e.field === 'name')).toBe(true);
    });

    it('steps 2, 3 and 4 are always non-blocking', () => {
      const step2 = validateStep(2, {} as any);
      const step3 = validateStep(3, {} as any);
      const step4 = validateStep(4, {} as any);
      expect(step2.isValid).toBe(true);
      expect(step3.isValid).toBe(true);
      expect(step4.isValid).toBe(true);
    });

    it('step 2: required messages use plural agreement for route points and countries (D-008)', () => {
      // NOTE: the blocking step-2 required messages come from the wizard validator,
      // not from formValidation.validateStep (which is non-blocking for steps 2-4).
      const {
        validateStep: validateWizardStep,
      } = require('@/utils/travelWizardValidation');
      const step2 = validateWizardStep(2, {} as any);
      const messages = step2.errors.map((e: { message: string }) => e.message);
      expect(messages).toContain('Точки маршрута обязательны для заполнения');
      expect(messages).toContain('Страны маршрута обязательны для заполнения');
      // regression guard: must not revert to the neuter "обязательно" form
      expect(messages).not.toContain('Точки маршрута обязательно для заполнения');
    });
  });

  describe('getModerationIssues', () => {
    it('provides target step and anchor for each critical field', () => {
      const issues = getModerationIssues({
        name: '',
        description: '',
        countries: [],
        categories: [],
        coordsMeTravel: [],
        gallery: [],
        travel_image_thumb_small_url: null,
      } as any, []);

      const byKey = Object.fromEntries(issues.map(i => [i.key, i]));

      expect(byKey.name.targetStep).toBe(1);
      expect(byKey.description.targetStep).toBe(1);
      expect(byKey.countries.targetStep).toBe(2);
      expect(byKey.route.targetStep).toBe(2);
      expect(byKey.categories.targetStep).toBe(5);
      expect(byKey.categories.anchorId).toBe('travelwizard-extras-categories');
      expect(byKey.photos.targetStep).toBe(3);
      expect(byKey.photos.anchorId).toBe('travelwizard-media-cover');
    });
  });

  describe('getModerationErrors', () => {
    it('returns human-readable list for missing critical fields', () => {
      const errors = getModerationErrors({
        name: '',
        description: '',
        countries: [],
        categories: [],
        coordsMeTravel: [],
        gallery: [],
        travel_image_thumb_small_url: null,
      } as any, []);

      expect(errors).toContain('Название');
      expect(errors).toContain('Описание');
      expect(errors).toContain('Страны (минимум одна)');
      expect(errors).toContain('Категории (минимум одна)');
      expect(errors).toContain('Маршрут (минимум одна точка)');
      expect(errors).toContain('Фото или обложка');
    });

    it('returns empty list when all critical fields are present', () => {
      const errors = getModerationErrors({
        name: 'Test',
        description: 'X'.repeat(60),
        countries: ['1'],
        categories: ['city'],
        coordsMeTravel: [{ lat: 1, lng: 2, categories: [7] }],
        gallery: ['/gallery/img.jpg'],
        travel_image_thumb_small_url: null,
      } as any, []);

      expect(errors).toEqual([]);
    });

    // Бэк (`_validate_coordinate_categories_for_moderation`) отвечает 400 на любую
    // отправку на модерацию, если хоть у одной точки пустой `categories`. Раньше FE
    // этого не знал: запрос улетал, ответ приходил массивом объектов, и пользователь
    // видел «Ошибка запроса» без единой подсказки (прод, travel/619).
    it('reports route points without categories and names them', () => {
      const errors = getModerationErrors({
        name: 'Test',
        description: 'X'.repeat(60),
        countries: ['1'],
        categories: ['city'],
        coordsMeTravel: [
          { lat: 1, lng: 2, categories: [7], address: 'Rynek 5 \u00b7 Бытом \u00b7 Польша' },
          { lat: 3, lng: 4, categories: [], address: 'Zabrzańska 5 \u00b7 Бытом \u00b7 Польша' },
        ],
        gallery: ['/gallery/img.jpg'],
        travel_image_thumb_small_url: null,
      } as any, []);

      expect(errors).toHaveLength(1);
      expect(errors[0]).toContain('#2');
      expect(errors[0]).toContain('Zabrzańska 5');
    });

    it('does not duplicate the point-categories issue when the route is empty', () => {
      const errors = getModerationErrors({
        name: 'Test',
        description: 'X'.repeat(60),
        countries: ['1'],
        categories: ['city'],
        coordsMeTravel: [],
        gallery: ['/gallery/img.jpg'],
        travel_image_thumb_small_url: null,
      } as any, []);

      expect(errors).toEqual(['Маршрут (минимум одна точка)']);
    });

    it('treats either gallery or cover image as satisfying photos requirement', () => {
      const withCoverOnly = getModerationErrors({
        name: 'Test',
        description: 'X'.repeat(60),
        countries: ['1'],
        categories: ['city'],
        coordsMeTravel: [{ lat: 1, lng: 2 }],
        gallery: [],
        travel_image_thumb_small_url: 'cover.jpg',
      } as any, []);

      expect(withCoverOnly).not.toContain('Фото или обложка');
    });
  });

  describe('structural moderation readiness', () => {
    const base = { name: 'Fixture trip', description: 'x'.repeat(60), countries: ['1'], categories: ['2'],
      coordsMeTravel: [{ lat: 1, lng: 2, categories: [7] }], gallery: ['/gallery/fixture.jpg'] };
    it.each([null, {}, { lat: null, lng: 2 }, { lat: ' ', lng: 2 }, { lat: 91, lng: 2 }, { lat: 1, lng: 181 }, { lat: Infinity, lng: 2 }])('rejects invalid route element %j', (point) => {
      const issues = getModerationIssues({ ...base, coordsMeTravel: [point] });
      expect(issues.map(issue => issue.key)).toContain('route');
      expect(issues.find(issue => issue.key === 'route')?.anchorId).toBe('markers-list-root');
    });
    it('does not count invalid media or category placeholders and does not block draft navigation', () => {
      const invalid = { ...base, countries: [null, ''], categories: ['', 0], coordsMeTravel: [{ lat: 1, lng: 2, categories: [null, '', 0, 'bad'] }],
        gallery: [null, {}, { id: '', url: '' }, 'blob:https://fixture.invalid/dead'], travel_image_thumb_small_url: '   ' } as any;
      expect(getModerationIssues(invalid).map(issue => issue.key)).toEqual(expect.arrayContaining(['countries', 'categories', 'pointCategories', 'photos']));
      expect(validateStep(2, invalid).isValid).toBe(true);
      expect(validateStep(3, invalid).isValid).toBe(true);
    });
    it('accepts zero coordinates with actual numeric IDs and durable media', () => {
      expect(getModerationIssues({ ...base, coordsMeTravel: [{ lat: 0, lng: '0', categories: ['7'] }], gallery: [{ id: 12, url: '/gallery/12/img.jpg' }] })).toEqual([]);
    });
    it('fails a mixed route containing a valid point plus a damaged point', () => {
      expect(getModerationIssues({ ...base, coordsMeTravel: [...base.coordsMeTravel, null] }).map(issue => issue.key)).toContain('route');
    });
  });

  describe('primitive validators', () => {
    it('validateName: rejects empty, too short and too long names, accepts valid', () => {
      expect(validateName('')).toEqual({
        field: 'name',
        message: 'Название обязательно для заполнения',
      });

      expect(validateName('ab')).toEqual({
        field: 'name',
        message: 'Название должно содержать минимум 3 символа',
      });

      const longName = 'a'.repeat(201);
      expect(validateName(longName)).toEqual({
        field: 'name',
        message: 'Название не должно превышать 200 символов',
      });

      expect(validateName('Valid name')).toBeNull();
    });

    it('validateDescription: enforces required and minimum length of 50 chars', () => {
      expect(validateDescription('')).toEqual({
        field: 'description',
        message: 'Описание обязательно для заполнения',
      });

      const short = 'x'.repeat(10);
      const tooShort = validateDescription(short);
      expect(tooShort).toEqual({
        field: 'description',
        message:
          'Опишите маршрут чуть подробнее (минимум 50 символов), чтобы путешественникам было понятно, чего ожидать.',
      });

      const valid = 'x'.repeat(60);
      expect(validateDescription(valid)).toBeNull();
    });

    it('validateCountries / validateCategories: require at least one item', () => {
      expect(validateCountries([])).toEqual({
        field: 'countries',
        message: 'Выберите хотя бы одну страну',
      });
      expect(validateCountries(['BY'])).toBeNull();

      expect(validateCategories([])).toEqual({
        field: 'categories',
        message: 'Выберите хотя бы одну категорию',
      });
      expect(validateCategories(['city-break'])).toBeNull();
    });

    it('validateMarkers: requires at least one marker', () => {
      expect(validateMarkers([])).toEqual({
        field: 'coordsMeTravel',
        message: 'Добавьте хотя бы одну точку маршрута на карте',
      });
      expect(validateMarkers([{ lat: 1, lng: 2 } as any])).toBeNull();
    });

    it('validateYear: accepts empty, rejects invalid range and invalid values', () => {
      expect(validateYear(undefined)).toBeNull();
      expect(validateYear('')).toBeNull();

      const tooOld = validateYear('1899');
      expect(tooOld?.field).toBe('year');

      const farFuture = validateYear(String(new Date().getFullYear() + 5));
      expect(farFuture?.field).toBe('year');

      expect(validateYear(2024)).toBeNull();
    });

    it('validateDays: ignores empty, validates range 1..365', () => {
      expect(validateDays(undefined)).toBeNull();
      expect(validateDays('')).toBeNull();

      expect(validateDays(0)).toEqual({
        field: 'number_days',
        message: 'Количество дней должно быть от 1 до 365',
      });

      expect(validateDays(400)).toEqual({
        field: 'number_days',
        message: 'Количество дней должно быть от 1 до 365',
      });

      expect(validateDays(10)).toBeNull();
    });

    it('validatePeople: ignores empty, validates range 1..100', () => {
      expect(validatePeople(undefined)).toBeNull();
      expect(validatePeople('')).toBeNull();

      expect(validatePeople(0)).toEqual({
        field: 'number_peoples',
        message: 'Количество людей должно быть от 1 до 100',
      });

      expect(validatePeople(101)).toEqual({
        field: 'number_peoples',
        message: 'Количество людей должно быть от 1 до 100',
      });

      expect(validatePeople(5)).toBeNull();
    });

    it('rejects noninteger or partial numeric values without requiring optional fields', () => {
      for (const [validator, valid, field] of [
        [validateYear, '2025', 'year'],
        [validateDays, '2', 'number_days'],
        [validatePeople, '2', 'number_peoples'],
      ] as const) {
        expect(validator(valid)).toBeNull();
        expect(validator(`  ${valid}  `)).toBeNull();
        expect(validator(null)).toBeNull();
        expect(validator('  ')).toBeNull();
        for (const invalid of [`${valid}abc`, `${valid}.5`, `${valid}.0`, `${valid}e0`, '0x10', 'Infinity',
          'NaN', '９', Number(valid) + 0.5, Infinity, NaN, Number.MAX_SAFE_INTEGER + 1]) {
          expect(validator(invalid)?.field).toBe(field);
        }
      }
    });

    it('validateYouTubeLink: ignores empty value and validates format', () => {
      expect(validateYouTubeLink(undefined)).toBeNull();
      expect(validateYouTubeLink('')).toBeNull();

      const invalid = validateYouTubeLink('https://example.com/video');
      expect(invalid).toEqual({
        field: 'youtube_link',
        message: 'Введите корректную ссылку на YouTube',
      });

      expect(validateYouTubeLink('https://www.youtube.com/watch?v=abc123')).toBeNull();
      expect(validateYouTubeLink('https://youtu.be/abc123')).toBeNull();
    });
  });

  describe('validateTravelForm + getFieldError', () => {
    it('aggregates all field errors into ValidationResult', () => {
      const result = validateTravelForm({} as any);
      expect(result.isValid).toBe(false);

      const fields = result.errors.map(e => e.field).sort();
      expect(fields).toEqual([
        'categories',
        'coordsMeTravel',
        'countries',
        'description',
        'name',
      ].sort());
    });

    it('returns valid result for fully correct data', () => {
      const data = {
        name: 'Trip',
        description: 'X'.repeat(60),
        countries: ['BY'],
        categories: ['city'],
        coordsMeTravel: [{ lat: 1, lng: 2 }],
        year: String(new Date().getFullYear()),
        number_days: '7',
        number_peoples: '3',
      } as any;

      const result = validateTravelForm(data);
      expect(result.isValid).toBe(true);
      expect(result.errors).toEqual([]);
    });

    it('getFieldError: returns message for field or null', () => {
      const errors = [
        { field: 'name', message: 'Ошибка имени' },
        { field: 'description', message: 'Ошибка описания' },
      ];

      expect(getFieldError('name', errors)).toBe('Ошибка имени');
      expect(getFieldError('missing', errors)).toBeNull();
    });
  });
});
