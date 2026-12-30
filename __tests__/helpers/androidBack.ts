import { useEffect, useState } from 'react'
import { BackHandler } from 'react-native'
import { act } from '@testing-library/react-native'

// One mounted screen per test. Simulate focus changes without unmounting its children.
const listeners = new Set<(focused: boolean) => void>()
export function useMockFocusEffect(effect: () => void | (() => void)) {
  const [focused, setFocused] = useState(true)
  useEffect(() => {
    listeners.add(setFocused)
    return () => { listeners.delete(setFocused) }
  }, [])
  useEffect(() => focused ? effect() : undefined, [effect, focused])
}

export function mockAndroidBack() {
  const handlers = new Set<Parameters<typeof BackHandler.addEventListener>[1]>()
  const spy = jest.spyOn(BackHandler, 'addEventListener').mockImplementation((_, handler) => {
    handlers.add(handler)
    return { remove: () => { handlers.delete(handler) } }
  })
  return {
    focus: (focused: boolean) => act(() => { listeners.forEach(update => update(focused)) }),
    async press() {
      let consumed = false
      await act(() => {
        consumed = [...handlers].reverse().some(handler => handler({ type: 'hardwareBackPress', timeStamp: Date.now() }))
      })
      return consumed
    },
    restore: () => spy.mockRestore(),
    handlers,
  }
}
