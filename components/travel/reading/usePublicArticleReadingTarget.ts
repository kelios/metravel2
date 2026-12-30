import { useMemo } from 'react'
import { Platform } from 'react-native'
import { usePathname } from 'expo-router'

import { useTravelOwnPath } from '@/components/travel/details/useTravelOwnPath'
import type { Travel } from '@/types/types'
import { publicArticleReadingTarget } from './articleReadingPublicPath'

/**
 * Цель панели чтения. Её наличие зависит только от экрана статьи, поэтому первый
 * кадр гидратации совпадает с сервером под любым адресом. Глобальный адрес лишь
 * обновляет объект: потребители заново сверяют `isActualPublicArticleReadingPath`
 * и снимают панель при уходе, а при возврате ставят её обратно.
 */
export function usePublicArticleReadingTarget(travel: Travel) {
  const ownPath = useTravelOwnPath()
  const pathname = usePathname()
  return useMemo(() => {
    void pathname
    return Platform.OS === 'web' ? publicArticleReadingTarget(travel, ownPath) : undefined
  }, [travel, ownPath, pathname])
}
