// The API sends a legacy credit line combining fixed UI copy and verbatim attribution.
// Only the known fixed phrases are localized; names, dates, and unknown credits stay intact.
export function presentPreviewCredit(text: string):
  | { kind: 'reference'; subject: 'place' | 'lake'; attribution: string }
  | { kind: 'description' }
  | { kind: 'generic'; text: string } {
  const match = /^Иллюстрация, созданная ИИ · (озеро, )?референс (.+)$/.exec(text)
  if (match) return { kind: 'reference', subject: match[1] ? 'lake' : 'place', attribution: match[2] }
  if (text === 'Иллюстрация, созданная ИИ по описанию здания') return { kind: 'description' }
  return { kind: 'generic', text }
}
