import { readWorksheetStorage, writeWorksheetStorage, subscribeWorksheetStorage } from '@/utils/games/worksheetStorage.web'
import * as native from '@/utils/games/worksheetStorage.ts'

const ownKey = 'synthetic-worksheet-owner-a'
const otherKey = 'synthetic-worksheet-owner-b'
afterEach(() => { window.localStorage.removeItem(ownKey); window.localStorage.removeItem(otherKey); jest.restoreAllMocks() })

it('stores by exact key and does not report success when the browser denies writes', () => {
  expect(writeWorksheetStorage(ownKey, '{"draft":1}')).toBe(true)
  expect(readWorksheetStorage(ownKey)).toBe('{"draft":1}')
  expect(readWorksheetStorage(otherKey)).toBeNull()
  jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw Error('denied') })
  expect(writeWorksheetStorage(ownKey, '{"draft":2}')).toBe(false)
  expect(readWorksheetStorage(ownKey)).toBe('{"draft":1}')
  jest.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw Error('denied') })
  expect(readWorksheetStorage(ownKey)).toBeNull()
})

it('matches only the exact storage key or browser clear and detaches the same listener', () => {
  const callback = jest.fn()
  const remove = subscribeWorksheetStorage(ownKey, callback)
  window.dispatchEvent(new StorageEvent('storage', { key: otherKey }))
  expect(callback).not.toHaveBeenCalled()
  window.dispatchEvent(new StorageEvent('storage', { key: ownKey }))
  window.dispatchEvent(new StorageEvent('storage', { key: null }))
  expect(callback).toHaveBeenCalledTimes(2)
  remove()
  window.dispatchEvent(new StorageEvent('storage', { key: ownKey }))
  expect(callback).toHaveBeenCalledTimes(2)
})

it('never represents native no-op as a saved worksheet', () => {
  const cb = jest.fn()
  const cleanup = native.subscribeWorksheetStorage(ownKey, cb)
  expect(native.readWorksheetStorage(ownKey)).toBeNull()
  expect(native.writeWorksheetStorage(ownKey, 'synthetic')).toBe(false)
  cleanup()
  expect(cb).not.toHaveBeenCalled()
})
