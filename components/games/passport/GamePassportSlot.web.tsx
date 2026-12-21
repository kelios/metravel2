import { lazy, Suspense, type ReactNode } from 'react'
import { ScrollView } from 'react-native'

import ErrorBoundary from '@/components/ui/ErrorBoundary'

const GamePassport = lazy(() => Promise.resolve(import('../slot/gamesEmbedModules'))
  .then(m => ({ default: m.GamePassport })))

// Игровой стор и каталог загружаются только в личном профиле на web.
export default function GamePassportSlot() {
  return (
    <ErrorBoundary fallback={<></>}>
      <Suspense fallback={null}><GamePassport /></Suspense>
    </ErrorBoundary>
  )
}

export function GuestPassportLayout({ overview, paddingBottom, children }: {
  overview: boolean
  paddingBottom: number
  children: ReactNode
}) {
  return (
    <ScrollView key={String(overview)} contentContainerStyle={{ paddingBottom }}>
      {overview && <GamePassportSlot />}
      {children}
      {!overview && <GamePassportSlot />}
    </ScrollView>
  )
}
