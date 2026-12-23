import React, { useLayoutEffect } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { registerActiveQueryClient } from '@/api/activeQueryClient'
import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client'

import { AuthProvider } from '@/context/AuthContext'
import { FavoritesProvider } from '@/context/FavoritesProvider'
import ThemedPaperProvider from '@/components/ui/ThemedPaperProvider'
import { LocaleProvider } from '@/i18n/LocaleProvider'
import { queryPersistenceOptions } from '@/utils/queryPersist'

interface AppProvidersProps {
  queryClient: any
  children: React.ReactNode
  deferAuthProvider?: boolean
  authDeferMode?: 'idle' | 'interaction'
  deferFavoritesProvider?: boolean
  favoritesDeferMode?: 'idle' | 'interaction'
}

// Inside the native persistence provider and the locale boot gate: only a
// committed QueryClient is visible to auth/favorites imperative work.
function CommittedQueryClient({ children }: { children: React.ReactNode }) {
  const client = useQueryClient()
  useLayoutEffect(() => registerActiveQueryClient(client), [client])
  return <>{children}</>
}

export default function AppProviders({ queryClient, children }: AppProvidersProps) {
  return (
    <LocaleProvider>
      <ThemedPaperProvider>
        <PersistQueryClientProvider
          client={queryClient}
          persistOptions={queryPersistenceOptions}
        >
          <CommittedQueryClient>
            <AuthProvider>
              <FavoritesProvider>{children}</FavoritesProvider>
            </AuthProvider>
          </CommittedQueryClient>
        </PersistQueryClientProvider>
      </ThemedPaperProvider>
    </LocaleProvider>
  )
}
