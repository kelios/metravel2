import { Suspense } from 'react'
import { Platform, View } from 'react-native'

import StandaloneScreen from '@/components/layout/StandaloneScreen'
import { NotFoundContent } from '@/components/screens/NotFoundContent'
import { lazyHydratedInPlace } from '@/utils/lazyHydratedInPlace'
import { SCREEN_HEADER_DESKTOP_PROPS, webDataSetProps } from '@/utils/webProps'

// RootDocumentStack statically imports this error screen; keep the header graph
// lazy so ordinary documents never load it due to the catch-all route.
const NotFoundHeader = lazyHydratedInPlace<{ notFound: boolean }>(
  () => import('@/components/layout/CustomHeader'),
)

export default function NotFoundScreen() {
  return (
    <StandaloneScreen>
      {Platform.OS === 'web' && (
        // Same initial SSR/client markup: critical CSS hides the header on
        // phone layouts, preserving their current recovery screen geometry.
        <View {...SCREEN_HEADER_DESKTOP_PROPS}>
          <Suspense fallback={<View {...webDataSetProps({ headerSlot: '' })} aria-hidden />}>
            <NotFoundHeader notFound />
          </Suspense>
        </View>
      )}
      <NotFoundContent />
    </StandaloneScreen>
  )
}
