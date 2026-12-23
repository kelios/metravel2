import { finiteNumericOrDefault, parseFiniteNumericDto, parseFiniteNumericString, strictFiniteNumber } from '@/utils/finiteNumeric'
import { toFiniteCoordinate } from '@/utils/webViewBridge'

it.each([
  [null, null], [undefined, null], ['', null], ['  ', null], [true, null], [false, null],
  [[], null], [{}, null], ['12 metres', null], ['0x10', null],
  [NaN, null], [Infinity, null], ['Infinity', null], ['1e309', null],
  [0, 0], ['0', 0], [-4, -4], [' -3.25 ', -3.25], ['1e1', 10],
])('validates numeric DTO %p => %p', (value, expected) => {
  expect(parseFiniteNumericDto(value)).toBe(expected)
  expect(finiteNumericOrDefault(value, 73)).toBe(expected ?? 73)
})

it('only parses numeric strings in the explicit compatibility parser', () => {
  expect(strictFiniteNumber('1')).toBeNull()
  expect(strictFiniteNumber(0)).toBe(0)
  expect(parseFiniteNumericString(1)).toBeNull()
  expect(parseFiniteNumericString('1')).toBe(1)
})

it('does not turn missing coordinates into the Gulf of Guinea, preserves zero and WGS84 bounds', () => {
  expect(toFiniteCoordinate(null, '')).toBeNull()
  expect(toFiniteCoordinate(true, 20)).toBeNull()
  expect(toFiniteCoordinate(0, '0')).toEqual({ latitude: 0, longitude: 0 })
  expect(toFiniteCoordinate(91, 20)).toBeNull()
  expect(toFiniteCoordinate(50, -181)).toBeNull()
})
