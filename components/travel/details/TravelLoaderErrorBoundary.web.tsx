import { lazy, Suspense, useEffect, useState, useSyncExternalStore } from 'react'
import { onlineManager } from '@tanstack/react-query'
import type { ErrorBoundaryProps } from 'expo-router'
import LoaderScreenErrorBoundary from '@/components/ui/LoaderScreenErrorBoundary'
import { isExpoLoaderError } from '@/components/ui/ErrorBoundary'
import { getErrorStatus } from '@/api/parsers/apiResponseParser'
import TravelDetailsLoadingFallback from './TravelDetailsLoadingFallback'
import { TravelNotFound } from './TravelDetailsErrorStates'
import { useTravelDetailsShellStyles } from './TravelDetailsShellStyles'
import { loadTravelOfflineReader } from './loadTravelOfflineReader.web'

const TravelOfflineReader = lazy(loadTravelOfflineReader)

const subscribe = (listener: () => void) => onlineManager.subscribe(listener)
const getOnline = () => onlineManager.isOnline()
const getServerOnline = () => true

function isMissingTravel(error: Error, loaderError: boolean): boolean {
  if (getErrorStatus(error) === 404 || ('httpStatus' in error && error.httpStatus === 404)) return true
  if (!loaderError) return false
  const cause = error.cause
  // Expo Router wraps the fetcher's HTTP failure as an Error cause.
  return getErrorStatus(cause) === 404 ||
    (cause instanceof Error && cause.message === 'Failed to fetch loader data: 404')
}

/** A failed network loader must not hide the existing local-package reader. */
export default function TravelLoaderErrorBoundary(props: ErrorBoundaryProps) {
  const online = useSyncExternalStore(subscribe, getOnline, getServerOnline)
  const loaderError = isExpoLoaderError(props.error)
  const missingTravel = isMissingTravel(props.error, loaderError)
  const styles = useTravelDetailsShellStyles()
  const [useLocalReader, setUseLocalReader] = useState(false)

  useEffect(() => {
    if (loaderError && !missingTravel && !online) setUseLocalReader(true)
  }, [loaderError, missingTravel, online])

  if (missingTravel) return <TravelNotFound styles={styles} />
  // Keep the reader mounted on reconnect: its query refreshes in the background.
  if (loaderError && (!online || useLocalReader)) return <Suspense fallback={<TravelDetailsLoadingFallback />}><TravelOfflineReader /></Suspense>
  return <LoaderScreenErrorBoundary {...props} />
}
