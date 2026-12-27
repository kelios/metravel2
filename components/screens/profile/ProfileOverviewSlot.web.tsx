import { Suspense, useState, type ComponentProps } from 'react'
import { ActivityIndicator } from 'react-native'
import ErrorBoundary from '@/components/ui/ErrorBoundary'
import { lazyWithRetry } from '@/utils/chunkReload'

type OverviewProps = ComponentProps<typeof import('./ProfileOverviewTab').ProfileOverviewTab>

function OverviewContent(props: OverviewProps) {
  // React.lazy remembers a rejected import. Resetting the boundary remounts this
  // child, so a retry after reconnecting starts a fresh import.
  const [Overview] = useState(() => lazyWithRetry(
    () => import('./ProfileOverviewTab').then(({ ProfileOverviewTab }) => ({ default: ProfileOverviewTab })),
    { name: 'ProfileOverviewTab' },
  ))
  return (
    <Suspense fallback={<ActivityIndicator />}>
      <Overview {...props} />
    </Suspense>
  )
}

export function ProfileOverviewTab(props: OverviewProps) {
  return (
    <ErrorBoundary>
      <OverviewContent {...props} />
    </ErrorBoundary>
  )
}
