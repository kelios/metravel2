import { AppState } from 'react-native'

/** Native timer pauses when app is inactive or backgrounded. */
export function subscribeGameBackgroundPause(pause: () => void): () => void {
  const subscription = AppState.addEventListener('change', state => {
    if (state === 'background' || state === 'inactive') pause()
  })
  if (AppState.currentState === 'background' || AppState.currentState === 'inactive') pause()
  return () => subscription.remove()
}
