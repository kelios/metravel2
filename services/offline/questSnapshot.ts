import type { ApiQuestAnswerInput, ApiQuestBundle, ApiQuestStep } from '@/api/questTypes';
import { resolveAnswerPattern, resolveStepInputType } from '@/utils/questStepInput';

const decode = (value: unknown): unknown => {
  if (typeof value !== 'string') return value;
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
};

const publicInput = (mode: unknown, minLength: unknown): ApiQuestAnswerInput => {
  if (mode === 'any' || mode === 'any_number') return { mode };
  if (mode !== 'any_text') return { mode: 'checked' };
  const n = Number(minLength);
  return { mode, min_length: Number.isInteger(n) && n > 0 ? n : 1 };
};

const isStep = (value: unknown): value is ApiQuestStep =>
  !!value && typeof value === 'object' && !Array.isArray(value);

const privateFields = ['answer_pattern', 'answer_type', 'answer_value', 'answer_variants', 'accepted_answers', 'answerDisplay'] as const;
type LegacyStep = ApiQuestStep & Partial<Record<typeof privateFields[number], unknown>>;

const isPublic = (step: unknown): boolean => {
  if (!isStep(step) || privateFields.some((key) => key in step)) return false;
  const input = step.answer_input;
  if (!input) return false;
  const expected = publicInput(input.mode, input.min_length);
  return input.mode === expected.mode && input.min_length === expected.min_length
    && Object.keys(input).length === Object.keys(expected).length;
};

function publicStep(step: ApiQuestStep): ApiQuestStep {
  const hasPublicInput = 'answer_input' in step;
  const pattern = hasPublicInput ? {} : resolveAnswerPattern(step.answer_pattern);
  const type = pattern.type ?? step.answer_type ?? 'checked';
  const value = pattern.value ?? step.answer_value;
  const input = step.answer_input;
  const metadata = hasPublicInput
    ? publicInput(input?.mode, input?.min_length)
    : publicInput(type, type === 'any_text' ? (decode(value) as { min_length?: unknown } | null)?.min_length : undefined);
  const clean: LegacyStep = { ...step, answer_input: metadata };
  if (!hasPublicInput) clean.input_type = resolveStepInputType(type, String(value ?? ''), step.input_type);
  for (const key of privateFields) delete clean[key];
  return clean;
}

/** One boundary for passive downloads, explicit pins, and pre-#4238 packages. */
export function publicQuestSnapshot(bundle: ApiQuestBundle): ApiQuestBundle {
  // Preserve identity to skip storage writes for already migrated packages.
  if (!('is_completed_by_me' in bundle || 'user_rating' in bundle)
    && Array.isArray(bundle.steps) && bundle.steps.every(isPublic)
    && (bundle.intro === null || isPublic(bundle.intro))) return bundle;
  const steps = decode(bundle.steps);
  const intro = decode(bundle.intro);
  const clean = {
    ...bundle,
    steps: Array.isArray(steps) ? steps.filter(isStep).map(publicStep) : [],
    intro: isStep(intro) ? publicStep(intro) : null,
  };
  delete clean.is_completed_by_me;
  delete clean.user_rating;
  return clean;
}
