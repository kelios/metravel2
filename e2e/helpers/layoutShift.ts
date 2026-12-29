export type Shift = {
  startTime: number
  value: number
  hadRecentInput: boolean
  /** Что сдвинулось — только для отчёта: упавший прогон без этого не разобрать. */
  sources?: Array<{ node: string; from: number[]; to: number[] }>
}

/** CLS по правилу Core Web Vitals: худшее окно с паузой до 1 с и длиной до 5 с. */
export function maxSessionCls(entries: Shift[]) {
  let total = 0, highest = 0, start = -Infinity, last = -Infinity
  for (const entry of entries.filter(entry => !entry.hadRecentInput)) {
    if (entry.startTime - last >= 1000 || entry.startTime - start >= 5000) {
      total = 0
      start = entry.startTime
    }
    total += entry.value
    highest = Math.max(total, highest)
    last = entry.startTime
  }
  return highest
}
