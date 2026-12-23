import { createHapticPreference, HAPTIC_PREFERENCE_KEY } from '@/utils/hapticPreference'

it('is quiet while hydrating and preserves a saved opt-out after restart', async () => {
  let value: string | null = null
  const storage = { getItem: jest.fn(async (_key: string) => value), setItem: jest.fn(async (_key: string, next: string) => { value = next }) }
  const first = createHapticPreference(storage)
  expect(first.isEnabled()).toBe(false)
  await first.load()
  expect(first.isEnabled()).toBe(true)
  expect(await first.setEnabled(false)).toBe(true)
  expect(storage.setItem).toHaveBeenCalledWith(HAPTIC_PREFERENCE_KEY, '0')
  const restarted = createHapticPreference(storage)
  expect(restarted.isEnabled()).toBe(false)
  await restarted.load()
  expect(restarted.isEnabled()).toBe(false)
  expect(await restarted.setEnabled(true)).toBe(true)
  expect(restarted.isEnabled()).toBe(true)
})
it('failed storage read is quiet and a failed opt-out applies in memory with explicit error', async () => {
  const storage = { getItem: jest.fn().mockRejectedValueOnce(Error('read unavailable')), setItem: jest.fn().mockRejectedValueOnce(Error('write unavailable')) }
  const preference = createHapticPreference(storage)
  await preference.load()
  expect(preference.getSnapshot()).toMatchObject({ enabled: false, ready: true, error: 'read' })
  expect(await preference.setEnabled(false)).toBe(false)
  expect(preference.getSnapshot()).toMatchObject({ enabled: false, ready: true, error: 'write' })
  expect(preference.isEnabled()).toBe(false)
})
