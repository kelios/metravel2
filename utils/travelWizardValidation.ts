import { getEditorVisibleTextLength } from './editorVisibleText';
/**
 * Централизованная система валидации для Travel Wizard
 * Каждый шаг имеет свои правила валидации
 */

import { TravelFormData } from '@/types/types';
import { translate as i18nT, translatePlural } from '@/i18n'
import { getNoteModerationIssues, resolveTravelPublicationFormat } from '@/utils/travelNote'
import { getTravelWizardCoverUrl } from '@/utils/travelWizardCover';


type UnknownRecord = Record<string, unknown>;

export interface ValidationResult {
  isValid: boolean;
  errors: ValidationError[];
  warnings: ValidationWarning[];
}

export interface ValidationError {
  field: string;
  message: string;
  severity: 'error';
  anchorId?: string; // Для навигации к полю
}

export interface ValidationWarning {
  field: string;
  message: string;
  severity: 'warning';
  anchorId?: string;
}

export interface FieldValidationResult {
  isValid: boolean;
  error?: string;
  warning?: string;
  characterCount?: number;
  maxLength?: number;
  minLength?: number;
}

interface FieldRule {
  minLength?: number;
  maxLength?: number;
  minItems?: number;
  pattern?: RegExp;
  /**
   * How to count length for string fields.
   * - 'plain': use raw string length
   * - 'html': strip tags/entities and count visible text length
   */
  content?: 'plain' | 'html';
  label: string;
  /**
   * Optional override for the "required" error message.
   * Use when the label is plural/feminine and the default neuter
   * `<label> обязательно для заполнения` would not agree grammatically.
   */
  requiredMessage?: string;
}

interface StepRule {
  required?: string[];
  recommended?: string[];
  fields?: Record<string, FieldRule>;
}

/**
 * Правила валидации для каждого шага
 */
export const STEP_VALIDATION_RULES: Record<number, StepRule> = {
  1: {
    // Шаг 1: Основная информация
    required: ['name', 'description'],
    fields: {
      name: {
        minLength: 3,
        maxLength: 200,
        get label() { return i18nT('errorsStatic:utils.travelWizardValidation.nazvanie_puteshestviya_7d8dd724') },
      },
      description: {
        minLength: 50,
        content: 'html',
        get label() { return i18nT('errorsStatic:utils.travelWizardValidation.opisanie_a9350f71') },
      },
    },
  },
  2: {
    // Шаг 2: Маршрут
    required: ['coordsMeTravel', 'countries'],
    fields: {
      coordsMeTravel: {
        minItems: 1,
        get label() { return i18nT('errorsStatic:utils.travelWizardValidation.tochki_marshruta_d726f00e') },
        get requiredMessage() { return i18nT('travel:utils.travelWizardValidation.required.routePoints') },
      },
      countries: {
        minItems: 1,
        get label() { return i18nT('errorsStatic:utils.travelWizardValidation.strany_marshruta_27ec69ae') },
        get requiredMessage() { return i18nT('travel:utils.travelWizardValidation.required.countries') },
      },
    },
  },
  3: {
    // Шаг 3: Медиа
    required: [],
    recommended: ['coverImage', 'gallery'],
    fields: {
      coverImage: {
        get label() { return i18nT('errorsStatic:utils.travelWizardValidation.glavnoe_izobrazhenie_e97ccba0') },
      },
      gallery: {
        minItems: 3,
        get label() { return i18nT('errorsStatic:utils.travelWizardValidation.galereya_fotografiy_751bf667') },
      },
      youtube_link: {
        pattern: /^(https?:\/\/)?(www\.)?(youtube\.com|youtu\.be)\/.+$/,
        get label() { return i18nT('errorsStatic:utils.travelWizardValidation.ssylka_na_youtube_21b1f224') },
      },
    },
  },
  4: {
    // Шаг 4: Детали
    required: [],
    recommended: ['plus', 'minus', 'recommendation'],
    fields: {
      plus: {
        maxLength: 1000,
        content: 'html',
        get label() { return i18nT('errorsStatic:utils.travelWizardValidation.plyusy_puteshestviya_17596d43') },
      },
      minus: {
        maxLength: 1000,
        content: 'html',
        get label() { return i18nT('errorsStatic:utils.travelWizardValidation.minusy_puteshestviya_1f8fbc38') },
      },
      recommendation: {
        maxLength: 2000,
        content: 'html',
        get label() { return i18nT('errorsStatic:utils.travelWizardValidation.rekomendatsii_e0ccf331') },
      },
      budget: {
        get label() { return i18nT('errorsStatic:utils.travelWizardValidation.byudzhet_c5ee397d') },
      },
    },
  },
  5: {
    // Шаг 5: Дополнительные параметры
    required: [],
    recommended: ['categories', 'transports'],
    fields: {
      categories: {
        minItems: 1,
        get label() { return i18nT('errorsStatic:utils.travelWizardValidation.kategorii_0f84d789') },
      },
      transports: {
        get label() { return i18nT('errorsStatic:utils.travelWizardValidation.transport_02adfc61') },
      },
      complexity: {
        get label() { return i18nT('errorsStatic:utils.travelWizardValidation.slozhnost_a6592127') },
      },
      companions: {
        get label() { return i18nT('errorsStatic:utils.travelWizardValidation.kompaniya_3cdbd9a3') },
      },
      month: {
        get label() { return i18nT('errorsStatic:utils.travelWizardValidation.sezon_965dbedd') },
      },
    },
  },
  6: {
    // Шаг 6: Публикация (все обязательные поля для модерации)
    required: ['name', 'description', 'coordsMeTravel', 'countries', 'categories'],
    fields: {
      name: {
        minLength: 3,
        maxLength: 200,
        get label() { return i18nT('errorsStatic:utils.travelWizardValidation.nazvanie_puteshestviya_7d8dd724') },
      },
      description: {
        minLength: 50,
        content: 'html',
        get label() { return i18nT('errorsStatic:utils.travelWizardValidation.opisanie_a9350f71') },
      },
      coordsMeTravel: {
        minItems: 1,
        get label() { return i18nT('errorsStatic:utils.travelWizardValidation.tochki_marshruta_d726f00e') },
        get requiredMessage() { return i18nT('travel:utils.travelWizardValidation.required.routePoints') },
      },
      countries: {
        minItems: 1,
        get label() { return i18nT('errorsStatic:utils.travelWizardValidation.strany_marshruta_27ec69ae') },
        get requiredMessage() { return i18nT('travel:utils.travelWizardValidation.required.countries') },
      },
      categories: {
        minItems: 1,
        get label() { return i18nT('errorsStatic:utils.travelWizardValidation.kategorii_0f84d789') },
      },
    },
  },
};

function getStringLengthForRules(value: string, rules: FieldRule | undefined): number {
  if (rules?.content === 'html') return getEditorVisibleTextLength(value);
  return value.length;
}

function isEmptyForRules(value: unknown, rules: FieldRule | undefined): boolean {
  if (value === null || value === undefined) return true;
  if (Array.isArray(value)) return value.length === 0;
  if (typeof value === 'string') {
    if (value === '') return true;
    if (rules?.content === 'html') return getEditorVisibleTextLength(value) === 0;
    return value.trim().length === 0;
  }
  return false;
}

function getValidationFieldValue(formData: TravelFormData, fieldName: string): unknown {
  const data = formData as unknown as UnknownRecord;

  if (fieldName === 'coverImage') {
    return getTravelWizardCoverUrl(
      data.travel_image_thumb_small_url,
      data.travel_image_thumb_url,
      data.travelImageThumbUrlArr,
      data.travelImageThumbUrArr,
    );
  }

  return data[fieldName];
}

/**
 * Валидация конкретного поля
 */
export function validateField(
  _fieldName: string,
  value: unknown,
  rules: FieldRule | undefined
): FieldValidationResult {
  if (!rules) {
    return { isValid: true };
  }

  const result: FieldValidationResult = {
    isValid: true,
  };

  // Проверка на пустое значение
  const isEmpty = isEmptyForRules(value, rules);

  // Минимальная длина
  if (rules.minLength !== undefined) {
    const length = typeof value === 'string' ? getStringLengthForRules(value, rules) : 0;
    result.characterCount = length;
    result.minLength = rules.minLength;
    result.maxLength = rules.maxLength;

    if (length < rules.minLength && !isEmpty) {
      result.isValid = false;
      result.error = translatePlural('travel:utils.travelWizardValidation.minLength', rules.minLength, { value2: length });
    }
  }

  // Максимальная длина
  if (rules.maxLength !== undefined) {
    const length = typeof value === 'string' ? getStringLengthForRules(value, rules) : 0;
    result.characterCount = length;
    result.maxLength = rules.maxLength;

    if (length > rules.maxLength) {
      result.isValid = false;
      result.error = translatePlural('travel:utils.travelWizardValidation.maxLength', rules.maxLength, { value2: length });
    }
  }

  // Минимальное количество элементов (для массивов)
  if (rules.minItems !== undefined && Array.isArray(value)) {
    if (value.length < rules.minItems) {
      result.isValid = false;
      result.error = translatePlural('travel:utils.travelWizardValidation.minItems', rules.minItems);
    }
  }

  // Паттерн (регулярное выражение)
  if (rules.pattern && typeof value === 'string' && value.length > 0) {
    if (!rules.pattern.test(value.trim())) {
      result.isValid = false;
      result.error = i18nT('travel:utils.travelWizardValidation.invalidFormat');
    }
  }

  return result;
}

/**
 * Валидация всего шага
 */
export function validateStep(
  step: number,
  formData: TravelFormData
): ValidationResult {
  const rules = STEP_VALIDATION_RULES[step as keyof typeof STEP_VALIDATION_RULES];
  if (!rules) {
    return { isValid: true, errors: [], warnings: [] };
  }

  const errors: ValidationError[] = [];
  const warnings: ValidationWarning[] = [];

  // Проверка обязательных полей
  if (rules.required) {
    for (const fieldName of rules.required) {
      const value = getValidationFieldValue(formData, fieldName);
      const fieldRules = rules.fields?.[fieldName];
      const isEmpty = isEmptyForRules(value, fieldRules);

      if (isEmpty) {
        errors.push({
          field: fieldName,
          message:
            fieldRules?.requiredMessage ||
            i18nT('travel:utils.travelWizardValidation.requiredField', { value1: fieldRules?.label || fieldName }),
          severity: 'error',
          anchorId: `field-${fieldName}`,
        });
      } else {
        // Валидация значения
        const validation = validateField(fieldName, value, fieldRules);
        if (!validation.isValid && validation.error) {
          errors.push({
            field: fieldName,
            message: i18nT('errors:utils.travelWizardValidation.value1_value2_9c115ed4', { value1: fieldRules?.label || fieldName, value2: validation.error }),
            severity: 'error',
            anchorId: `field-${fieldName}`,
          });
        }
      }
    }
  }

  // Проверка рекомендуемых полей (warnings)
  if (rules.recommended) {
    for (const fieldName of rules.recommended) {
      const value = getValidationFieldValue(formData, fieldName);
      const fieldRules = rules.fields?.[fieldName];
      const isEmpty = isEmptyForRules(value, fieldRules);

      if (isEmpty) {
        warnings.push({
          field: fieldName,
          message: i18nT('errors:utils.travelWizardValidation.rekomenduetsya_zapolnit_value1_52401d05', { value1: fieldRules?.label || fieldName }),
          severity: 'warning',
          anchorId: `field-${fieldName}`,
        });
      }
    }
  }

  // Optional fields remain optional. Once populated, report their declared
  // limits/format (including a recommendation's non-empty minimum) without
  // introducing a new required field or blocking progress to the next step.
  for (const [fieldName, fieldRules] of Object.entries(rules.fields ?? {})) {
    if (rules.required?.includes(fieldName)) continue;
    const value = getValidationFieldValue(formData, fieldName);
    if (isEmptyForRules(value, fieldRules)) continue;
    const validation = validateField(fieldName, value, fieldRules);
    if (!validation.isValid && validation.error) {
      warnings.push({
        field: fieldName,
        message: i18nT('errors:utils.travelWizardValidation.value1_value2_9c115ed4', {
          value1: fieldRules.label || fieldName, value2: validation.error,
        }),
        severity: 'warning',
        anchorId: `field-${fieldName}`,
      });
    }
  }

  return {
    isValid: errors.length === 0,
    errors,
    warnings,
  };
}

/**
 * Получить прогресс заполнения шага (0-100%)
 */
export function getStepProgress(step: number, formData: TravelFormData): number {
  const rules = STEP_VALIDATION_RULES[step as keyof typeof STEP_VALIDATION_RULES];
  if (!rules) return 100;

  const allFields = [
    ...(rules.required || []),
    ...(rules.recommended || []),
  ];

  if (allFields.length === 0) return 100;

  let filledCount = 0;
  for (const fieldName of allFields) {
    const value = getValidationFieldValue(formData, fieldName);
    // Используем те же правила пустоты, что и валидация шага: для html-полей
    // пустота считается по видимому тексту (<p></p> не «заполнено»).
    const isEmpty = isEmptyForRules(value, rules.fields?.[fieldName]);

    if (!isEmpty) {
      filledCount++;
    }
  }

  return Math.round((filledCount / allFields.length) * 100);
}

/**
 * Проверка готовности к публикации (все критичные поля заполнены)
 */
export function validateReadyForModeration(formData: TravelFormData): {
  isValid: boolean;
  missingFields: string[];
} {
  // Заметка (#2666) готова по своему короткому набору; полная статья — по шагу 6.
  if (resolveTravelPublicationFormat(formData) === 'note') {
    const issues = getNoteModerationIssues(formData);
    return { isValid: issues.length === 0, missingFields: issues.map((issue) => issue.key) };
  }
  const validation = validateStep(6, formData);

  return {
    isValid: validation.isValid,
    missingFields: validation.errors.map(e => e.field),
  };
}

export function isReadyForModeration(formData: TravelFormData): {
  ready: boolean;
  missingFields: string[];
} {
  const validation = validateReadyForModeration(formData);

  return {
    ready: validation.isValid,
    missingFields: validation.missingFields,
  };
}

/**
 * Получить качественную оценку заполнения
 */
export function getQualityScore(formData: TravelFormData): {
  score: number; // 0-100
  level: 'poor' | 'fair' | 'good' | 'excellent';
  suggestions: string[];
} {
  let score = 0;
  const suggestions: string[] = [];
  const descriptionLength = getEditorVisibleTextLength(formData.description);
  const plusLength = getEditorVisibleTextLength(formData.plus);
  const minusLength = getEditorVisibleTextLength(formData.minus);
  const recommendationLength = getEditorVisibleTextLength(formData.recommendation);

  // Базовые поля (40 баллов)
  if (formData.name && formData.name.length >= 10) score += 10;
  if (descriptionLength >= 100) score += 15;
  if (formData.coordsMeTravel && formData.coordsMeTravel.length >= 3) score += 15;
  else if (formData.coordsMeTravel && formData.coordsMeTravel.length >= 1) score += 10;

  // Медиа (30 баллов)
  const hasCover = getValidationFieldValue(formData, 'coverImage');
  const hasGallery = formData.gallery && formData.gallery.length >= 3;
  const hasVideo = formData.youtube_link && formData.youtube_link.length > 0;

  if (hasCover) score += 10;
  else suggestions.push(i18nT('errors:utils.travelWizardValidation.dobavte_glavnoe_izobrazhenie_9fc0ee73'));

  if (hasGallery) score += 15;
  else suggestions.push(i18nT('errors:utils.travelWizardValidation.dobavte_minimum_3_foto_v_galereyu_f7e7a6c1'));

  if (hasVideo) score += 5;

  // Детали (20 баллов)
  if (plusLength >= 50) score += 7;
  else suggestions.push(i18nT('errors:utils.travelWizardValidation.opishite_plyusy_puteshestviya_02447f46'));

  if (minusLength >= 50) score += 7;
  else suggestions.push(i18nT('errors:utils.travelWizardValidation.opishite_minusy_puteshestviya_c5391d5f'));

  if (recommendationLength >= 50) score += 6;
  else suggestions.push(i18nT('errors:utils.travelWizardValidation.dobavte_rekomendatsii_a9facebb'));

  // Параметры (10 баллов)
  if (formData.categories && formData.categories.length > 0) score += 5;
  else suggestions.push(i18nT('errors:utils.travelWizardValidation.vyberite_kategorii_aaff2ffc'));

  if (formData.transports && formData.transports.length > 0) score += 5;

  // The publish panel already renders quality suggestions. Carry forward
  // populated optional field warnings from the media/details steps. Exclude
  // the existing gallery recommendation so it appears only once.
  if (resolveTravelPublicationFormat(formData) !== 'note') {
    for (const step of [3, 4]) {
      for (const warning of validateStep(step, formData).warnings) {
        const rule = STEP_VALIDATION_RULES[step].fields?.[warning.field];
        if (warning.field !== 'gallery' && !isEmptyForRules(getValidationFieldValue(formData, warning.field), rule)) {
          suggestions.push(warning.message);
        }
      }
    }
  }


  let level: 'poor' | 'fair' | 'good' | 'excellent';
  if (score >= 90) level = 'excellent';
  else if (score >= 60) level = 'good';
  else if (score >= 40) level = 'fair';
  else level = 'poor';

  return { score, level, suggestions };
}
