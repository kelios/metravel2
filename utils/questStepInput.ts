import type { ApiQuestStep } from '@/api/questTypes';

export function resolveStepInputType(
    answerType: string,
    answerValue: string,
    apiInputType?: ApiQuestStep['input_type']
): ApiQuestStep['input_type'] {
    switch (answerType) {
        case 'any_text':
        case 'exact_any':
            return 'text';
        case 'range':
        case 'any_number':
        case 'approx':
            return 'number';
        case 'exact': {
            if (apiInputType === 'number') {
                const normalized = answerValue.replace(',', '.').trim();
                return normalized !== '' && Number.isFinite(Number(normalized)) ? 'number' : 'text';
            }
            return apiInputType;
        }
        default:
            return apiInputType;
    }
}

export function resolveAnswerPattern(pattern: ApiQuestStep['answer_pattern']): { type?: string; value?: unknown } {
    if (!pattern) return {};
    if (typeof pattern === 'string') {
        try {
            const parsed = JSON.parse(pattern) as unknown;
            if (parsed && typeof parsed === 'object') {
                const record = parsed as Record<string, unknown>;
                return {
                    type: typeof record.type === 'string' ? record.type : undefined,
                    value: record.value,
                };
            }
        } catch {
            // Backend returns a raw string only for non-JSON legacy values.
        }
        return { type: pattern, value: '' };
    }
    return pattern;
}
