import React, { useMemo } from 'react'
import { StyleSheet, Text, View } from 'react-native'

import Button from '@/components/ui/Button'
import ButtonGroup from '@/components/ui/ButtonGroup'
import { useThemedColors } from '@/hooks/useTheme'
import { translatePlural, translate as i18nT } from '@/i18n'


type Colors = ReturnType<typeof useThemedColors>

interface QuestGuestGateProps {
  /** Сколько точек гость уже прошёл — показываем в тексте «сохраним прогресс». */
  passedCount: number
  onLogin: () => void
  onRegister: () => void
  /** Мягкий гейт: гость может закрыть и вернуться к пройденным точкам. */
  onDismiss: () => void
  /**
   * Гейт стоит внутри панели финала, у которой свои фон и поля: внешний отступ, рамка,
   * поля и фон карточки сняты, иначе на телефоне 320 паре кнопок не хватает ширины ряда.
   */
  embedded?: boolean
  testID?: string
}

/**
 * Мягкий гейт после N бесплатных точек гостя. Не форсит закрытие квеста:
 * «Сохраним прогресс — войди или зарегистрируйся». Кнопки ведут на /login
 * и /registration с redirect обратно на текущий квест.
 */
export default function QuestGuestGate({
  passedCount,
  onLogin,
  onRegister,
  onDismiss,
  embedded = false,
  testID,
}: QuestGuestGateProps) {
  const colors = useThemedColors()
  const styles = useMemo(() => createStyles(colors), [colors])

  return (
    <View style={[styles.card, embedded && styles.cardEmbedded]} testID={testID}>
      <Text style={styles.title}>{i18nT('quests:components.quests.QuestGuestGate.sohranim_tvoy_progress_b99df14f')}</Text>
      <Text style={styles.lead}>
        {i18nT('quests:components.quests.QuestGuestGate.ty_proshel_ca229b47', { value1: passedCount, value2: pluralPoints(passedCount) })}</Text>

      {/*
        Три подписи в ряд на телефоне не помещаются («Вернуться к пройденным точкам» +
        «Зарегистрироваться» + «Войти» шире ряда на любой ширине до 390): редкое действие
        стоит отдельной строкой по ширине подписи, пара «регистрация / вход» — в группе.
      */}
      <Button
        variant="ghost"
        size="sm"
        label={i18nT('quests:components.quests.QuestGuestGate.vernutsya_k_proydennym_tochkam_ac57c14e')}
        onPress={onDismiss}
        testID="quest-guest-gate-dismiss"
        accessibilityLabel={i18nT('quests:components.quests.QuestGuestGate.vernutsya_k_proydennym_tochkam_kvesta_8320b119')}
        style={styles.dismiss}
      />
      <ButtonGroup>
        <Button
          variant="outline"
          label={i18nT('quests:components.quests.QuestGuestGate.zaregistrirovatsya_84006714')}
          onPress={onRegister}
          testID="quest-guest-gate-register"
          accessibilityLabel={i18nT('quests:components.quests.QuestGuestGate.zaregistrirovatsya_chtoby_sohranit_progress__5164906b')}
        />
        <Button
          variant="primary"
          label={i18nT('quests:components.quests.QuestGuestGate.voyti_5f893cd8')}
          onPress={onLogin}
          testID="quest-guest-gate-login"
          accessibilityLabel={i18nT('quests:components.quests.QuestGuestGate.voyti_chtoby_sohranit_progress_kvesta_a58fb69a')}
        />
      </ButtonGroup>
    </View>
  )
}

const pluralPoints = (count: number): string => {
  return translatePlural('quests:components.quests.QuestGuestGate.pointNounAccusative', count)
}

const createStyles = (colors: Colors) =>
  StyleSheet.create({
    card: {
      gap: 12,
      margin: 16,
      padding: 20,
      borderRadius: 16,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surface,
      maxWidth: 560,
      width: '100%',
      alignSelf: 'center',
    },
    // Внутри панели финала гейт — не вложенная карточка: фон, поля и скругление уже даёт
    // панель. Своя рамка с полями отнимала у ряда кнопок 42 px, и на телефоне 320 пара
    // «регистрация / вход» (нужно 246 px) вставала столбиком в ряду 214 px.
    cardEmbedded: {
      margin: 0,
      padding: 0,
      borderWidth: 0,
      backgroundColor: 'transparent',
    },
    title: {
      color: colors.text,
      fontSize: 20,
      fontWeight: '900',
    },
    lead: {
      color: colors.textMuted,
      fontSize: 15,
      lineHeight: 22,
    },
    dismiss: {
      alignSelf: 'flex-start',
      maxWidth: '100%',
    },
  })
