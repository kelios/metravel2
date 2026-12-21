import type { ReactNode } from 'react'
import type { PeerBadgeReceived } from '@/api/achievements'

export type DesktopGuestPeerBadgeFlowProps = {
  received: PeerBadgeReceived[]
  children: (items: PeerBadgeReceived[]) => ReactNode
}
