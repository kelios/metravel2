import type { ReactNode } from 'react'

// В приложениях раздел игр ещё не доступен (#4276). Оставляем гостевой профиль без изменений.
export default function GamePassportSlot() {
  return null
}

export function GuestPassportLayout({ children }: {
  overview: boolean
  paddingBottom: number
  children: ReactNode
}) {
  return children
}
