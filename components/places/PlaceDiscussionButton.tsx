import { useEffect, useRef, useState } from 'react'
import { Platform, StyleSheet, Text, type ViewInstance } from 'react-native'
import Feather from '@expo/vector-icons/Feather'
import { useRouter } from 'expo-router'

import PlaceCommentsPanel from '@/components/places/PlaceCommentsPanel'
import CardActionPressable from '@/components/ui/CardActionPressable'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import { useThemedColors } from '@/hooks/useTheme'
import { useTranslation } from '@/i18n/LocaleProvider'
import { replaceWebUrlQuery } from '@/utils/webUrlQuery'

import { PLACE_DISCUSSION_PARAM } from './placeDiscussionUrl'

type Props = {
  pointId: number
  placeTitle: string
  /** Это обсуждение записано в адрес (`?discussion=`); адрес читает экран, не карточка. */
  requestedFromUrl?: boolean
}

export default function PlaceDiscussionButton({ pointId, placeTitle, requestedFromUrl = false }: Props) {
  const [open, setOpen] = useState(false)
  const colors = useThemedColors()
  const { t } = useTranslation()
  const router = useRouter()
  const buttonRef = useRef<ViewInstance>(null)
  const label = t('sharedStatic:placeComments.action')

  // #3706: обсуждение, записанное в адрес перед уходом на вход, открывается
  // снова — и после «Назад» со входа, и после самого входа.
  useEffect(() => {
    if (requestedFromUrl) setOpen(true)
  }, [requestedFromUrl])

  const close = () => {
    setOpen(false)
    // Фокус возвращает сама кнопка, а не окно: окно запоминает то, что было в
    // фокусе при открытии, а после «Назад» со входа смена маршрута успевает
    // перенести фокус на #main-content (`WebAppRuntimeEffects`) уже после того,
    // как кнопка сфокусировала себя. Кадр — чтобы сработать после возврата окна.
    if (Platform.OS === 'web') {
      requestAnimationFrame(() => (buttonRef.current as unknown as HTMLElement | null)?.focus?.())
    }
    if (Platform.OS === 'web') replaceWebUrlQuery({ [PLACE_DISCUSSION_PARAM]: null })
    if (requestedFromUrl) router.setParams({ [PLACE_DISCUSSION_PARAM]: undefined })
  }

  return (
    <>
      <CardActionPressable
        ref={buttonRef}
        style={styles.button}
        accessibilityLabel={Platform.OS === 'web' ? t('sharedStatic:placeComments.title', { place: placeTitle }) : label}
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen(true)}
        testID={`place-discussion-${pointId}`}
      >
        <Feather name="message-circle" size={16} color={colors.primaryText} />
        <Text style={[styles.label, { color: colors.primaryText }]}>{label}</Text>
      </CardActionPressable>
      {open && (
        <PlaceCommentsPanel
          pointId={pointId}
          placeTitle={placeTitle}
          onClose={close}
          onLeaveForSignIn={() => setOpen(false)}
        />
      )}
    </>
  )
}

const styles = StyleSheet.create({
  button: { minHeight: 44, alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: DESIGN_TOKENS.spacing.xs },
  label: { fontSize: 13, fontWeight: '600' },
})
