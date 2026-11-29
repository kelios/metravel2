type DurationFormatParams = Record<string, string | number | boolean | null | undefined>

export type DurationFormat = {
  t: (key: string, params?: DurationFormatParams) => string
  formatInteger: (value: number) => string
}

export function formatDurationMinutes(minutes: number, fmt: DurationFormat): string
export function formatQuestDurationMinutes(minutes: number | string | null | undefined, fmt: DurationFormat): string
