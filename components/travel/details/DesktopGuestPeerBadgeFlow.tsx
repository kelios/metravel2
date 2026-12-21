import type { DesktopGuestPeerBadgeFlowProps } from './desktopGuestPeerBadgeFlowTypes'

// Native and non-web resolution do not stage or wrap public peer data.
export default function DesktopGuestPeerBadgeFlow({ received, children }: DesktopGuestPeerBadgeFlowProps) {
  return children(received)
}
