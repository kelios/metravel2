// Приватное описание ошибки для отчёта о падении — общее для приложения
// (#2840) и сайта (#4222). Без зависимостей: модуль сайта грузится лениво.

/** Строка-кадр: V8/Hermes `at …` или JavaScriptCore/Firefox `fn@url:line:col`. */
const FRAME_LINE = /^\s*at\s|^[^\s@]*@\S*:\d+:\d+\s*$/

const ERROR_NAMES = new Set(['Error', 'TypeError', 'ReferenceError', 'SyntaxError', 'RangeError', 'URIError', 'EvalError', 'AggregateError'])

export const describeError = (error: unknown): { message: string; stack: string; fingerprint: string } => {
  if (!(error instanceof Error)) {
    return { message: 'Non-Error rejection', stack: '', fingerprint: String(error) }
  }
  // Произвольный message может содержать пароль, текст статьи или ответ API.
  // Regex-очистка не гарантирует приватность: передаём класс и координаты
  // JS-кадров с именами функций по строгой грамматике идентификаторов,
  // без текста, аргументов функций, URL query и личных путей.
  const name = ERROR_NAMES.has(error.name) ? error.name : 'Error'
  // V8 и Hermes начинают стек заголовком «Класс: сообщение», JavaScriptCore
  // (Safari, все браузеры iOS) — сразу верхним кадром: его не отбрасываем.
  const lines = String(error.stack ?? '').split('\n')
  const sourceFrames = (FRAME_LINE.test(lines[0] ?? '') ? lines : lines.slice(1)).filter((line) => /^\s*at\s|^[^\s@]*@/.test(line))
  const frames = sourceFrames.flatMap((line) => {
    const location = line.match(/(?:^|[\s(/\\@])([A-Za-z0-9_.-]+\.(?:js|jsx|ts|tsx|mjs|cjs|bundle|hbc))(?:\?[^()\r\n]*)?:(\d+):(\d+)\)?\s*$/)
    if (!location) return []
    const functionName = line.match(/^\s*at\s+(?:async\s+)?([A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)*)\s+\(/)?.[1]
      ?? line.match(/^([A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)*)@/)?.[1]
    const coordinates = `${location[1]}:${location[2]}:${location[3]}`
    return [`at ${functionName ? `${functionName} (${coordinates})` : coordinates}`]
  })
  return {
    message: name,
    stack: frames.join('\n'),
    // Только в памяти для подавления повторов, в отчёт не попадает.
    // Async-tail меняется после await даже у того же callsite. Первый кадр
    // стабилен; полный путь здесь различает index.ts из разных компонентов.
    fingerprint: `${error.name}:${error.message}:${sourceFrames[0]?.trim() ?? ''}`,
  }
}
