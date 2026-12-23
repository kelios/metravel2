import { Platform } from 'react-native'
import AsyncStorage from '@react-native-async-storage/async-storage'
import {
  getStorageBatch,
  setStorageBatch,
  removeStorageBatch,
  getAllStorageKeys,
  clearAllStorage,
} from '@/utils/storageBatch'

jest.mock('@react-native-async-storage/async-storage', () => ({
  multiGet: jest.fn(),
  multiSet: jest.fn(),
  multiRemove: jest.fn(),
  getAllKeys: jest.fn(),
  clear: jest.fn(),
}))

const mockedStorage = AsyncStorage as jest.Mocked<typeof AsyncStorage>

describe('storageBatch utils', () => {
  beforeEach(() => {
    jest.clearAllMocks()
  })

  describe('getStorageBatch', () => {
    it('returns empty object for empty keys', async () => {
      const result = await getStorageBatch([])
      expect(result).toEqual({})
      expect(mockedStorage.multiGet).not.toHaveBeenCalled()
    })

    it('returns key-value map from multiGet', async () => {
      mockedStorage.multiGet.mockResolvedValueOnce([
        ['k1', 'v1'],
        ['k2', null],
      ])

      const result = await getStorageBatch(['k1', 'k2'])

      expect(mockedStorage.multiGet).toHaveBeenCalledWith(['k1', 'k2'])
      expect(result).toEqual({ k1: 'v1', k2: null })
    })

    it('returns null for all keys when multiGet throws', async () => {
      mockedStorage.multiGet.mockRejectedValueOnce(new Error('boom'))

      const consoleError = jest.spyOn(console, 'error').mockImplementation(() => {})

      const result = await getStorageBatch(['a', 'b'])

      expect(result).toEqual({ a: null, b: null })
      expect(mockedStorage.multiGet).toHaveBeenCalled()

      consoleError.mockRestore()
    })
  })

  describe('setStorageBatch', () => {
    it('does nothing for empty items', async () => {
      await setStorageBatch([])
      expect(mockedStorage.multiSet).not.toHaveBeenCalled()
    })

    it('calls multiSet with items', async () => {
      const items: Array<[string, string]> = [
        ['a', '1'],
        ['b', '2'],
      ]

      await setStorageBatch(items)
      expect(mockedStorage.multiSet).toHaveBeenCalledWith(items)
    })

    it('rethrows error when multiSet fails', async () => {
      const error = new Error('set failed')
      mockedStorage.multiSet.mockRejectedValueOnce(error)
      const consoleError = jest.spyOn(console, 'error').mockImplementation(() => {})

      await expect(setStorageBatch([['a', '1']])).rejects.toBe(error)

      consoleError.mockRestore()
    })
  })

  describe('web fallback (iOS private mode)', () => {
    const originalPlatformOS = Platform.OS

    beforeEach(() => {
      Object.defineProperty(Platform, 'OS', { configurable: true, value: 'web' })
    })

    afterEach(() => {
      Object.defineProperty(Platform, 'OS', { configurable: true, value: originalPlatformOS })
    })

    it('does not throw and keeps values readable when multiSet fails', async () => {
      mockedStorage.multiSet.mockRejectedValueOnce(new DOMException('Quota', 'QuotaExceededError'))

      await expect(setStorageBatch([['userName', 'Alice'], ['userId', '7']])).resolves.toBeUndefined()

      // multiGet returns null (nothing persisted) — read must fall back to memory.
      mockedStorage.multiGet.mockResolvedValueOnce([
        ['userName', null],
        ['userId', null],
      ])
      const result = await getStorageBatch(['userName', 'userId'])
      expect(result).toEqual({ userName: 'Alice', userId: '7' })
    })

    it('failed latest write and delete shadow readable stale persistent metadata, then successful login clears override', async () => {
      const key = 'fixture-user-name'
      mockedStorage.multiSet.mockRejectedValueOnce(Error('quota'))
      await setStorageBatch([[key, 'NEW']])
      mockedStorage.multiGet.mockResolvedValueOnce([[key, 'OLD']])
      expect(await getStorageBatch([key])).toEqual({ [key]: 'NEW' })
      mockedStorage.multiRemove.mockRejectedValueOnce(Error('quota'))
      await removeStorageBatch([key])
      mockedStorage.multiGet.mockResolvedValueOnce([[key, 'OLD']])
      expect(await getStorageBatch([key])).toEqual({ [key]: null })
      mockedStorage.multiSet.mockResolvedValueOnce(undefined)
      await setStorageBatch([[key, 'LOGIN']])
      mockedStorage.multiGet.mockResolvedValueOnce([[key, 'PERSISTED']])
      expect(await getStorageBatch([key])).toEqual({ [key]: 'PERSISTED' })
    })

    it('older in-flight success cannot retire a newer deletion tombstone', async () => {
      const key = 'fixture-race-user'
      let release!: () => void
      let enter!: () => void
      const started = new Promise<void>(resolve => { enter = resolve })
      mockedStorage.multiSet.mockImplementationOnce(() => new Promise<void>(resolve => { release = resolve; enter() }))
      const old = setStorageBatch([[key, 'old']])
      await started
      mockedStorage.multiRemove.mockRejectedValueOnce(Error('quota'))
      const newer = removeStorageBatch([key])
      release(); await Promise.all([old, newer])
      mockedStorage.multiGet.mockResolvedValueOnce([[key, 'old']])
      expect(await getStorageBatch([key])).toEqual({ [key]: null })
    })

  })

  describe('removeStorageBatch', () => {
    it('does nothing for empty keys', async () => {
      await removeStorageBatch([])
      expect(mockedStorage.multiRemove).not.toHaveBeenCalled()
    })

    it('calls multiRemove with keys', async () => {
      await removeStorageBatch(['a', 'b'])
      expect(mockedStorage.multiRemove).toHaveBeenCalledWith(['a', 'b'])
    })

    it('swallows errors from multiRemove', async () => {
      mockedStorage.multiRemove.mockRejectedValueOnce(new Error('remove failed'))
      const consoleError = jest.spyOn(console, 'error').mockImplementation(() => {})

      await removeStorageBatch(['a'])

      // Ошибка не должна пробрасываться наружу
      expect(mockedStorage.multiRemove).toHaveBeenCalled()

      consoleError.mockRestore()
    })
  })

  describe('getAllStorageKeys', () => {
    it('returns keys array when getAllKeys succeeds', async () => {
      mockedStorage.getAllKeys.mockResolvedValueOnce(['x', 'y'])

      const keys = await getAllStorageKeys()
      expect(keys).toEqual(['x', 'y'])
    })

    it('returns empty array when getAllKeys throws', async () => {
      mockedStorage.getAllKeys.mockRejectedValueOnce(new Error('failed'))
      const consoleError = jest.spyOn(console, 'error').mockImplementation(() => {})

      const keys = await getAllStorageKeys()
      expect(keys).toEqual([])

      consoleError.mockRestore()
    })
  })

  describe('clearAllStorage', () => {
    it('calls AsyncStorage.clear on success', async () => {
      await clearAllStorage()
      expect(mockedStorage.clear).toHaveBeenCalled()
    })

    it('rethrows error when clear fails', async () => {
      const error = new Error('clear failed')
      mockedStorage.clear.mockRejectedValueOnce(error)
      const consoleError = jest.spyOn(console, 'error').mockImplementation(() => {})

      await expect(clearAllStorage()).rejects.toBe(error)

      consoleError.mockRestore()
    })
  })
})
