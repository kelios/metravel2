import { useCallback, useState } from 'react'

import { useScreenHeader } from '@/components/layout/ScreenHeaderContext'
import { useTranslation } from '@/i18n/LocaleProvider'
import { canShareNatively, shareOrCopy } from '@/utils/shareOrCopy'
import { showToast } from '@/utils/toast'

import { buildQuestScreenHeader, type QuestIntroShareAction, type QuestScreenHeaderInput } from './questScreenHeaderModel'

function useQuestIntroSharing(title: string, url?: string) {
  const { t } = useTranslation()
  const [manualUrl, setManualUrl] = useState<string>()

  const web = { title, url: url ?? '' }
  const canShare = Boolean(url) && canShareNatively(web)

  const action: QuestIntroShareAction | undefined = url ? {
    label: canShare
      ? t('questShareStatic:introShare.shareQuest')
      : t('questShareStatic:introShare.copyLink'),
    icon: canShare ? 'share-2' : 'copy',
    onPress: () => {
      void shareOrCopy({ web, native: { title, message: url }, copyText: url }).then((outcome) => {
        if (outcome === 'copied') {
          showToast({ type: 'success', text1: t('questShareStatic:finaleShare.linkCopied') })
        } else if (outcome === 'failed' || outcome === 'unavailable') {
          setManualUrl(url)
        }
      })
    },
  } : undefined

  return { action, manualUrl, closeManualLink: () => setManualUrl(undefined) }
}

/**
 * #2148: декларация шапки экрана прохождения квеста (контракт #2099). Зовёт её
 * визард — единственный владелец действий и сброса. На телефоне строка экрана
 * рисует название, (i), офлайн и «⋯»; на desktop декларация не показывается —
 * действия с подписями остаются в панели визарда.
 *
 * «Размер шрифта» в «⋯» открывает отдельный лист (`QuestFontScaleSheet`): его
 * состояние живёт здесь, рисует лист визард.
 */
export function useQuestScreenHeader({
  publicQuestUrl,
  ...input
}: Omit<QuestScreenHeaderInput, 'onOpenFontScale' | 'introShareAction'> & { publicQuestUrl?: string }) {
  const [fontScaleSheetOpen, setFontScaleSheetOpen] = useState(false)
  const openFontScaleSheet = useCallback(() => setFontScaleSheetOpen(true), [])
  const closeFontScaleSheet = useCallback(() => setFontScaleSheetOpen(false), [])
  const introSharing = useQuestIntroSharing(input.title, publicQuestUrl)

  useScreenHeader(buildQuestScreenHeader({
    ...input,
    onOpenFontScale: openFontScaleSheet,
    introShareAction: introSharing.action,
  }))

  return { fontScaleSheetOpen, closeFontScaleSheet, introSharing }
}
