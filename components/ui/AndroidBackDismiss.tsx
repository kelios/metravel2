import { useCallback } from 'react'
import { Platform } from 'react-native'

import { useAndroidBackHandler } from '@/hooks/useAndroidBackHandler'

type AndroidBackDismissProps = { open: boolean; onClose: () => void }

function BackSubscription({ open, onClose }: AndroidBackDismissProps) {
  useAndroidBackHandler(useCallback(() => {
    if (!open) return false
    onClose()
    return true
  }, [open, onClose]))
  return null
}

/** #5433: the system Back closes an open panel first; a closed one leaves Back to the screen. */
export default function AndroidBackDismiss(props: AndroidBackDismissProps) {
  return Platform.OS === 'android' ? <BackSubscription {...props} /> : null
}
