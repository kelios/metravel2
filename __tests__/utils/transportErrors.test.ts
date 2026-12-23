import { isServerStillWorkingAfter } from '@/api/clientErrors'
import { classifyCancellation, isTransportCancellation, parseHttpStatus } from '@/utils/transportErrors'

it.each([
  [new DOMException('Aborted', 'AbortError'), 'cancelled'],
  [new Error('Fetch request has been canceled'), 'cancelled'],
  [{ name: 'AbortError' }, 'cancelled'],
  [new Error('Request aborted'), 'cancelled'],
  [Object.assign(new Error('Request aborted by timeout'), { name: 'TimeoutError' }), 'timeout'],
  [new Error('Request aborted by timeout'), 'timeout'],
  [new Error('Fetch timed out'), 'timeout'],
  [new Error('Превышено время ожидания (1000ms). Попробуйте позже.'), 'timeout'],
  [new Error('Перавышаны час чакання (1000ms). Паспрабуйце пазней.'), 'timeout'],
  [new Error('Перевищено час очікування (1000ms). Спробуйте пізніше.'), 'timeout'],
  [new Error('Przekroczono limit czasu (1000 ms). Spróbuj ponownie później.'), 'timeout'],
  [new DOMException('Request aborted by timeout', 'AbortError'), 'cancelled'],
  [{ status: 0, response: { status: 504 }, message: 'request aborted' }, 'server-running'],
  [{ status: 504, message: 'request aborted' }, 'server-running'],
  [{ response: { status: 503 }, message: 'request cancelled' }, 'other'],
  [new Error('Network failed'), 'other'],
  [null, 'other'],
] as const)('classifies transport %p as %s', (error, kind) => {
  expect(classifyCancellation(error)).toBe(kind)
  expect(isTransportCancellation(error)).toBe(kind === 'cancelled')
})

it('recognizes explicit external cancellation without hiding structured HTTP failures', () => {
  expect(classifyCancellation(new Error('generic transport failure'), { aborted: true })).toBe('cancelled')
  expect(classifyCancellation({ status: 504 }, { aborted: true })).toBe('server-running')
  expect(classifyCancellation({ status: 503, message: 'timeout' }, { aborted: true })).toBe('other')
  expect(classifyCancellation(new Error('Request aborted by timeout'), { aborted: true })).toBe('cancelled')
})

it.each([
  [{ status: 429 }, 429],
  [{ response: { status: 404 } }, 404],
  [{ status: '429' }, 429],
  [{ status: null, response: { status: '503' } }, 503],
  [{ status: 0 }, null],
  [{ status: 0, response: { status: '504' } }, 504],
  [{ status: '', response: { status: 504 } }, 504],
  [{ status: 'bogus', response: { status: 504 } }, 504],
  [{ status: 503, response: { status: 504 } }, 503],
  [{ status: null }, null],
  [{ status: '' }, null],
  [{ status: true }, null],
  [{ status: '429px' }, null],
  [{ status: 429.5 }, null],
  [{ status: 600 }, null],
  [null, null],
] as const)('extracts strict HTTP status %p => %p', (error, expected) => {
  expect(parseHttpStatus(error)).toBe(expected)
})

it('keeps the existing server-work guard for nested 504 and a local timeout', () => {
  expect(isServerStillWorkingAfter({ response: { status: '504' } })).toBe(true)
  expect(isServerStillWorkingAfter(Object.assign(new Error('timeout'), { name: 'TimeoutError' }))).toBe(true)
  expect(isServerStillWorkingAfter({ status: 503, message: 'timeout' })).toBe(false)
  expect(isServerStillWorkingAfter(new Error('Request aborted by timeout'))).toBe(true)
  expect(isServerStillWorkingAfter({ status: '', response: { status: 504 } })).toBe(true)
  expect(isServerStillWorkingAfter(new DOMException('Request aborted by timeout', 'AbortError'))).toBe(false)
  expect(isServerStillWorkingAfter(new Error('Przekroczono limit czasu (1000 ms). Spróbuj ponownie później.'))).toBe(true)
})
