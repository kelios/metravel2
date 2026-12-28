import { Share, type ShareContent } from 'react-native'

// The sheet tracks a resolved share. On Android this means OS handoff only.
// iOS also resolves dismissal, so route it through the same quiet exit as Web Share.
export async function share(content: ShareContent) {
  const result = await Share.share(content)
  if (result?.action === Share.sharedAction) return result
  if (result?.action === Share.dismissedAction) {
    throw Object.assign(new Error('Share dismissed'), { name: 'AbortError' })
  }
  throw new Error('Unexpected native share outcome')
}
