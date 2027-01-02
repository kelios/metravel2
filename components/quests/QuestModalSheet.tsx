// Общий хром модального листа квестов (#1795).
//
// Читалка отзывов и вход в форму отзыва живут на одном экране и раньше несли
// каждый свою копию «подложка + карточка + шапка + крестик». Копия у входа в
// отзыв к тому же теряла закрытие тапом по подложке, которое есть у соседнего
// модала. Хром теперь один; содержимое каждый экран передаёт детьми.

import { memo, useMemo, type ReactNode } from 'react'
import { Modal, Platform, Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native'
import Feather from '@expo/vector-icons/Feather'

import { useThemedColors, type ThemedColors } from '@/hooks/useTheme'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import KeyboardAvoidingContainer from '@/components/ui/KeyboardAvoidingContainer'
import ModalToastHost from '@/components/ui/ModalToastHost'

type Props = {
  visible: boolean
  onClose: () => void
  title: string
  /** Подпись крестика для скринридера. */
  closeLabel: string
  /** Подпись подложки: тап по ней закрывает лист. */
  overlayLabel: string
  animationType?: 'none' | 'fade' | 'slide'
  /** Android: рисовать оверлей под статус-баром (нижний лист формы). */
  statusBarTranslucent?: boolean
  sheetStyle?: StyleProp<ViewStyle>
  testID?: string
  closeTestID?: string
  nameWebDialog?: boolean
  children: ReactNode
}

function QuestModalSheet({
  visible,
  onClose,
  title,
  closeLabel,
  overlayLabel,
  animationType = 'fade',
  statusBarTranslucent = false,
  sheetStyle,
  testID,
  closeTestID,
  nameWebDialog,
  children,
}: Props) {
  const colors = useThemedColors()
  const styles = useMemo(() => createStyles(colors), [colors])

  const namedWeb = Platform.OS === 'web' && nameWebDialog
  const content = (
    <>
      <View style={styles.header}>
        <Text style={styles.title}>{title}</Text>
        <Pressable
          onPress={onClose}
          hitSlop={10}
          style={styles.closeButton}
          accessibilityRole="button"
          accessibilityLabel={closeLabel}
          testID={closeTestID}
        >
          <Feather name="x" size={20} color={colors.text} />
        </Pressable>
      </View>
      {children}
    </>
  )

  return (
    <Modal
      visible={visible}
      transparent
      animationType={animationType}
      statusBarTranslucent={statusBarTranslucent}
      onRequestClose={onClose}
      {...(namedWeb ? { 'aria-label': title } : {})}
    >
      {namedWeb ? (
        <View style={styles.overlay}>
          {/* RNW Modal already owns the single dialog and its keyboard trap.
              A plain backdrop responds to pointers without being focusable. */}
          <View style={StyleSheet.absoluteFill} testID={testID ? `${testID}-backdrop` : undefined} {...{ onClick: onClose, 'aria-hidden': true }} />
          <View style={[styles.sheet, sheetStyle]} testID={testID}>{content}</View>
        </View>
      ) : (
        <KeyboardAvoidingContainer style={styles.keyboardContainer}>
          <Pressable style={styles.overlay} onPress={onClose} accessible={false} accessibilityLabel={overlayLabel}>
            <Pressable
              style={[styles.sheet, sheetStyle]}
              onPress={(e) => e.stopPropagation()}
              accessible={false}
              testID={testID}
            >
              {content}
            </Pressable>
          </Pressable>
        </KeyboardAvoidingContainer>
      )}
      <ModalToastHost visible={visible} />
    </Modal>
  )
}

const createStyles = (colors: ThemedColors) =>
  StyleSheet.create({
    keyboardContainer: { flex: 1 },
    overlay: {
      flex: 1,
      backgroundColor: 'rgba(0,0,0,0.55)',
      justifyContent: 'center',
      alignItems: 'center',
      padding: 16,
    },
    sheet: {
      width: '100%',
      maxWidth: 520,
      maxHeight: '85%',
      backgroundColor: colors.surface,
      borderRadius: DESIGN_TOKENS.radii.lg,
      paddingHorizontal: 18,
      paddingTop: 16,
      paddingBottom: 8,
      gap: 12,
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    title: {
      fontSize: 18,
      fontWeight: '700',
      color: colors.text,
    },
    closeButton: {
      width: 44,
      height: 44,
      borderRadius: 22,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.backgroundSecondary,
    },
  })

export default memo(QuestModalSheet)
