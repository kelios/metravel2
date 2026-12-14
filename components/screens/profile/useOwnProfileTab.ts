import { useCallback, useState } from 'react'
import { Platform } from 'react-native'
import { useLocalSearchParams, useRouter } from 'expo-router'

import type { ProfileTabKey } from '@/components/profile/ProfileTabs'

export const OWN_PROFILE_TABS = [
  'travels', 'publishedTravels', 'draftTravels', 'subscribers', 'subscriptions',
  'overview', 'stats', 'countries', 'worldmap', 'favorites', 'history',
] as const satisfies readonly ProfileTabKey[]

export function useOwnProfileTab(): readonly [ProfileTabKey, (tab: ProfileTabKey) => void] {
  const { tab } = useLocalSearchParams<{ tab?: string | string[] }>()
  const router = useRouter()
  const [nativeTab, setNativeTab] = useState<ProfileTabKey>('travels')
  const activeTab = Platform.OS === 'web'
    ? OWN_PROFILE_TABS.find((key) => key === tab) ?? 'travels'
    : nativeTab
  const setActiveTab = useCallback((key: ProfileTabKey) => {
    if (Platform.OS === 'web') {
      router.setParams({ tab: key === 'travels' ? undefined : key })
    } else {
      setNativeTab(key)
    }
  }, [router])
  return [activeTab, setActiveTab]
}
