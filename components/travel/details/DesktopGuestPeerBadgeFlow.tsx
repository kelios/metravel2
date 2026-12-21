import type { ReactNode } from 'react'
import type { PeerBadgeReceived } from '@/api/achievements'

export type DesktopGuestPeerBadgeFlowProps = {
  received: PeerBadgeReceived[]
  children: (items: PeerBadgeReceived[]) => ReactNode
}

// Native and non-web resolution do not stage or wrap public peer data.
export default function DesktopGuestPeerBadgeFlow({ received, children }: DesktopGuestPeerBadgeFlowProps) {
  return children(received)
}
