import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import { AppState, Text, View } from 'react-native'
import { useIsFocused, usePathname, useRouter, type Href } from 'expo-router'
import { useQuery } from '@tanstack/react-query'

import { queryKeys } from '@/api/queryKeys'
import { verifyUnfinishedQuest } from '@/api/questResume'
import { ResponsiveContainer } from '@/components/layout'
import Button from '@/components/ui/Button'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import { useQuestContentLocale } from '@/hooks/useQuestContentLocale'
import { questSessionGeneration, useQuestSessionGeneration } from '@/hooks/useQuestSessionGeneration'
import { useThemedColors } from '@/hooks/useTheme'
import { useTranslation } from '@/i18n/LocaleProvider'
import { useAuthStore } from '@/stores/authStore'
import { buildActiveQuestHref } from '@/utils/activeQuestResume'
import { isAuthTransitionBlocked } from '@/utils/authTransition'
import { resolveResumeOwner, resumeOwnerId, type ResumeOwner } from '@/utils/lastUnfinishedQuest'
import { questProgressUpgradeRequired, subscribeQuestProgressUpgrade } from '@/utils/questProgressQueue'

const currentOwner = () => {
  const auth = useAuthStore.getState()
  return resolveResumeOwner(auth.authReady, auth.isAuthenticated, auth.userId)
}

function ResumeOffer({ owner, generation, locale }: { owner: ResumeOwner; generation: string; locale: string }) {
  const { t } = useTranslation()
  const colors = useThemedColors()
  const router = useRouter()
  const mounted = useRef(false)
  const navigating = useRef(false)
  useLayoutEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])

  const ownerId = resumeOwnerId(owner)
  const subscribe = useCallback(
    (listener: () => void) => (ownerId === null ? () => {} : subscribeQuestProgressUpgrade(ownerId, listener)),
    [ownerId],
  )
  const readPause = () => ownerId !== null && questProgressUpgradeRequired(ownerId)
  const paused = useSyncExternalStore(subscribe, readPause, readPause)
  const current = () =>
    mounted.current &&
    !isAuthTransitionBlocked() &&
    currentOwner() === owner &&
    questSessionGeneration() === generation
  const { data, isFetching, isFetchedAfterMount, refetch } = useQuery({
    queryKey: queryKeys.unfinishedQuest(owner, generation, locale),
    enabled: !paused,
    queryFn: ({ signal }) => verifyUnfinishedQuest(owner, locale, signal, current),
    gcTime: 0,
    staleTime: 0,
    refetchOnMount: 'always',
    refetchOnWindowFocus: false,
    retry: false,
    networkMode: 'always',
  })
  if (paused || !data || !isFetchedAfterMount) return null

  const resume = async () => {
    if (navigating.current || isFetching || !current() || readPause()) return
    navigating.current = true
    try {
      const result = await refetch()
      const verified = result.data?.record
      if (
        !current() ||
        readPause() ||
        !result.isSuccess ||
        !verified ||
        verified.owner !== owner ||
        verified.questId !== data.record.questId ||
        verified.edition !== data.record.edition ||
        verified.serverId !== data.record.serverId ||
        verified.savedAt !== data.record.savedAt
      )
        return
      const href = buildActiveQuestHref(verified.cityId, verified.questId)
      if (href) router.push(href as Href)
    } finally {
      navigating.current = false
    }
  }

  return (
    <ResponsiveContainer padding>
      <View
        style={{
          marginTop: DESIGN_TOKENS.spacing.md,
          padding: DESIGN_TOKENS.spacing.sm,
          gap: DESIGN_TOKENS.spacing.xs,
          borderWidth: 1,
          borderRadius: DESIGN_TOKENS.radii.md,
          borderColor: colors.border,
          backgroundColor: colors.surface,
        }}
      >
        <Text style={{ ...DESIGN_TOKENS.typography.scale.bodyStrong, color: colors.text }}>
          {t('home:components.home.HomeUnfinishedQuest.title')}
        </Text>
        <Text style={{ ...DESIGN_TOKENS.typography.scale.body, color: colors.textSecondary }}>{data.title}</Text>
        <Button
          label={t('quests:components.quests.questWizardSections.prodolzhit_kvest_4cc1b452')}
          testID="home-continue-unfinished-quest"
          fullWidth
          disabled={isFetching}
          onPress={resume}
          style={{ minHeight: 48 }}
        />
      </View>
    </ResponsiveContainer>
  )
}

export default function HomeUnfinishedQuest() {
  const focused = useIsFocused()
  const path = usePathname()
  const locale = useQuestContentLocale()
  const generation = useQuestSessionGeneration()
  const owner = useAuthStore((auth) => resolveResumeOwner(auth.authReady, auth.isAuthenticated, auth.userId))
  const [active, setActive] = useState(() => !AppState.currentState || AppState.currentState === 'active')
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => setActive(state === 'active'))
    return () => sub.remove()
  }, [])
  if (!active || !focused || path !== '/' || !owner || isAuthTransitionBlocked()) return null
  return (
    <ResumeOffer
      key={JSON.stringify([owner, generation, locale])}
      owner={owner}
      generation={generation}
      locale={locale}
    />
  )
}
