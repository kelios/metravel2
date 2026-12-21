import { Suspense } from 'react'
import { Platform } from 'react-native'

import { withLazy } from '@/components/travel/details/TravelDetailsLazy'

const LazyChrome = withLazy(() => import('./travelAccessibilityModules'))

export type TravelDetailsAccessibilityChromeProps = {
  announcement: string
  announcementPriority: 'polite' | 'assertive'
  showSkipToContentLink: boolean
}

export default function TravelDetailsAccessibilityChrome(props: TravelDetailsAccessibilityChromeProps) {
  if (Platform.OS !== 'web' || (!props.showSkipToContentLink && !props.announcement)) return null

  return (
    <Suspense fallback={null}>
      <LazyChrome {...props} />
    </Suspense>
  )
}
