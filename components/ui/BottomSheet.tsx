import React, { useId, useMemo, useRef } from 'react'
import { Modal, PanResponder, Platform, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions, type StyleProp, type ViewStyle } from 'react-native'
import Feather from '@expo/vector-icons/Feather'

import { DESIGN_TOKENS } from '@/constants/designSystem'
import { asBottomDimension, useBottomChromeInset } from '@/components/layout/bottomChromeInset'
import CardActionPressable from '@/components/ui/CardActionPressable'
import KeyboardAvoidingContainer from '@/components/ui/KeyboardAvoidingContainer'
import KeyboardFormScrollView from '@/components/ui/KeyboardFormScrollView'
import { useSafeAreaInsetsSafe } from '@/hooks/useSafeAreaInsetsSafe'
import { useThemedColors, type ThemedColors } from '@/hooks/useTheme'
import { translate as i18nT } from '@/i18n'
import { webViewKeyboardProps, webViewStyle } from '@/utils/webProps'

const PANEL_PADDING_BOTTOM = 16
const SWIPE_CLOSE_DISTANCE = 56

type Props = {
  visible: boolean
  onClose: () => void
  title: string
  placement?: 'bottom' | 'center'
  children?: React.ReactNode
  /**
   * Тело само содержит `ScrollView`/список (свой ref, индикатор, порядок фокуса).
   * Без флага нижний лист прокручивает тело сам: панель ограничена по высоте, и
   * всё, что ниже края экрана, иначе недоступно (#4635).
   */
  ownScroll?: boolean
  /** Action lists opt in to wrapping real tab stops instead of the RNW scroll body. */
  wrapActionFocus?: boolean
  /** Actions or a form kept outside the scrollable body. */
  footer?: React.ReactNode
  /** Retain a body's height limit without letting consumers replace panel layout/insets. */
  panelStyle?: StyleProp<Pick<ViewStyle, 'maxHeight'>>
  /** The sheet holds a text field: keep the panel above the keyboard (native). */
  keyboardAware?: boolean
  /** Modal-layer siblings, e.g. ModalToastHost; never constrained by the panel. */
  modalContent?: React.ReactNode
  /** iOS: окно листа действительно закрылось (`Modal.onDismiss`) — см. #2115 в `ActionListSheet`. */
  onDismiss?: () => void
}

const claimTouch = () => true
const keepTouch = () => false
// Web: клик внутри листа — не клик по карточке, в которой лист смонтирован.
const WEB_ROOT_PROPS = { dataSet: { cardAction: 'true' } }

// RNW Modal retains the general trap. Its reverse boundary can focus the
// overflowing ScrollView (tabIndex=-1) before finding the last action (#5082).
// Handle just the two boundary transitions inside opted-in action panels.
function wrapActionSheetFocus(event: React.KeyboardEvent<HTMLElement>) {
  if (event.key !== 'Tab' || event.defaultPrevented || event.ctrlKey || event.altKey || event.metaKey) return
  const panel = event.currentTarget
  const active = panel.ownerDocument.activeElement
  if (!active || !panel.contains(active)) return
  const tabbable = Array.from(panel.querySelectorAll<HTMLElement>(
    'a[href], button, input, select, textarea, [tabindex], [contenteditable="true"]',
  )).filter(element => {
    if (element.tabIndex < 0 || element.matches(':disabled, input[type="hidden"]') ||
      element.closest('[hidden], [inert], [aria-hidden="true"], [aria-disabled="true"]')) return false
    const view = element.ownerDocument.defaultView
    for (let ancestor: HTMLElement | null = element; ancestor; ancestor = ancestor.parentElement) {
      const style = view?.getComputedStyle(ancestor)
      if (style?.display === 'none' || style?.visibility === 'hidden') return false
      if (ancestor === panel) break
    }
    return true
  }).sort((a, b) => (a.tabIndex || Infinity) - (b.tabIndex || Infinity))
  const first = tabbable[0]
  const last = tabbable.at(-1)
  const target = event.shiftKey && active === first ? last : !event.shiftKey && active === last ? first : undefined
  if (!target) return
  event.preventDefault()
  event.stopPropagation()
  target.focus()
}

/**
 * Единственный нижний лист приложения: Modal, затемнение, панель с ручкой,
 * заголовком и ✕. Списки действий (`ActionListSheet`), пояснения (`InfoSheet`) и
 * выбор статуса путешествия кладут в него только тело. Пять контрактов живут здесь
 * и больше нигде:
 *
 * 1. Свайп вниз по шапке закрывает лист (native, #2159/#2230). Шапка берёт
 *    касание на старте: если на старте ответчиком становится предок, RN на
 *    движении спрашивает только предков ответчика, и `onMoveShouldSet*` шапке
 *    уже не задаётся.
 * 2. Касание, начатое внутри листа, не уходит экрану под ним (native, #2231).
 *    Переговоры за касание идут по дереву React, а Modal — портал: нажимаемый
 *    предок листа (карточка каталога) участвует во всплытии и получал бы `onPress`
 *    от тапа по пустому месту листа. Границу держит обёртка ВНЕ Modal: в дереве
 *    React она предок содержимого листа, а нативно лежит в окне экрана и не
 *    предок вью листа. Это важно на Android — вью-ответчик перехватывает нативные
 *    касания своих потомков (`JSResponderHandler.onInterceptTouchEvent`), и
 *    панель в роли ответчика отняла бы жест у `ScrollView` тела.
 *    Следствие для тела листа: жест, которому нужно движение, берёт касание на
 *    старте (как шапка) или строится на gesture-handler — `onMoveShouldSet*`
 *    внутри листа не опрашивается.
 *    Web: Modal — портал React, и синтетический click всплывает по дереву React
 *    до `onClick` той же карточки. Корень листа помечен `data-card-action` —
 *    каноническая метка «клик не открывает карточку» (RULES.md).
 * 3. Нижний отступ — из общего резерва, без собственной высоты дока (#2153).
 *    Web: `useBottomChromeInset()` (док и плашки; 0 там, где дока нет) — padding
 *    корня, чтобы процентный `maxHeight` панели мерился от свободной высоты и
 *    шапка с ✕ всегда оставалась в экране (#4387). Native: Modal лежит поверх
 *    дока, поэтому отступа от края нет, а низ панели резервирует home
 *    indicator / навигационную панель; верх корня — safe-area выреза.
 * 4. Тело прокручивает сам лист, шапка с ✕ и `footer` остаются на месте. Свой
 *    `ScrollView` в теле — с `ownScroll` (#4635).
 * 5. Web: окно — `dialog` с именем из заголовка (`aria-labelledby`). Фокус
 *    встаёт на первый элемент панели, Escape закрывает, фокус возвращается к
 *    кнопке открытия — это делает RNW Modal для активного окна (#4082).
 *    Подложка только для указателя.
 */
const BottomSheet: React.FC<Props> = ({ visible, onClose, title, children, footer, placement = 'bottom', onDismiss, panelStyle, keyboardAware = false, modalContent, ownScroll = false, wrapActionFocus = false }) => {
  const colors = useThemedColors()
  const styles = useMemo(() => createStyles(colors), [colors])
  const isWeb = Platform.OS === 'web'
  const centered = placement === 'center'
  const Body = keyboardAware ? KeyboardFormScrollView : ScrollView
  const { width: viewportWidth } = useWindowDimensions()
  const { bottom: chromeBottom } = useBottomChromeInset()
  const insets = useSafeAreaInsetsSafe()
  const titleId = useId()

  // onClose читается из ref, чтобы PanResponder не пересоздавался между рендерами.
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose

  const swipeHandlers = useMemo(() => {
    if (isWeb || centered) return null
    const closeIfFarEnough = (dy: number) => {
      if (dy > SWIPE_CLOSE_DISTANCE) onCloseRef.current()
    }
    return PanResponder.create({
      // ✕ глубже шапки и выигрывает своё касание сам; отдавать жест на полпути нечему.
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: (_evt, g) => g.dy > 6 && Math.abs(g.dy) > Math.abs(g.dx),
      onPanResponderTerminationRequest: () => false,
      onPanResponderRelease: (_evt, g) => closeIfFarEnough(g.dy),
      onPanResponderTerminate: (_evt, g) => closeIfFarEnough(g.dy),
    }).panHandlers
  }, [centered, isWeb])

  // Web-резерв дока и плашек — отступ КОРНЯ, а не margin панели: процентный
  // `maxHeight` панели считается от content box корня, то есть от высоты над
  // доком и cookie-плашкой. С margin панели он считался от всего экрана, и лист
  // `maxHeight: 90%` над плашкой уезжал верхом за экран вместе с ✕ (#4387).
  // Верхний safe-area — тот же контракт сверху: шапка не уходит под вырез.
  const sheetRootInsets = {
    paddingTop: insets.top || 0,
    ...(isWeb ? { paddingBottom: asBottomDimension(chromeBottom) } : null),
  }
  const panelBottom = isWeb ? null : { paddingBottom: Math.max(insets.bottom || 0, PANEL_PADDING_BOTTOM) }

  const centeredInsets = {
    paddingTop: Math.max(insets.top, DESIGN_TOKENS.spacing.md),
    paddingBottom: Math.max(insets.bottom, DESIGN_TOKENS.spacing.md),
    paddingLeft: Math.max(insets.left, DESIGN_TOKENS.spacing.md),
    paddingRight: Math.max(insets.right, DESIGN_TOKENS.spacing.md),
  }

  const closeLabel = i18nT('common:action.close')

  const panel = (
    <View
      style={[styles.panel, centered ? styles.centeredPanel : panelBottom, panelStyle]}
      testID="bottom-sheet-panel"
      {...(wrapActionFocus ? webViewKeyboardProps({ onKeyDownCapture: wrapActionSheetFocus }) : {})}
    >
      <View style={styles.header} {...(swipeHandlers ?? {})}>
        {!centered && <View style={styles.handle} />}
        <View style={styles.headerRow}>
          <Text nativeID={titleId} style={[styles.title, centered && styles.dialogTitle]} accessibilityRole="header">{title}</Text>
          <CardActionPressable
            accessibilityRole="button"
            accessibilityLabel={closeLabel}
            title={closeLabel}
            onPress={onClose}
            enableWebClickFallback
            style={({ pressed }) => [styles.closeBtn, pressed && styles.closeBtnPressed]}
          >
            <Feather name="x" size={20} color={colors.text} />
          </CardActionPressable>
        </View>
      </View>
      {centered || !ownScroll ? (
        <Body style={styles.scrollBody} keyboardShouldPersistTaps="handled" testID="bottom-sheet-body">
          {children}
        </Body>
      ) : children}
      {footer}
    </View>
  )

  // Web: роль dialog, Escape, ловушку и возврат фокуса RNW даёт только
  // активному окну, а с `fade` окно активно лишь после `animationend` и ещё
  // 250 мс висит в DOM после закрытия. Без анимации Modal окно активно с
  // первого кадра; появление рисует fade корня, он ничего не гейтит (#4082).
  const sheet = (
    <Modal
      visible={visible}
      transparent
      animationType={isWeb ? 'none' : 'fade'}
      onRequestClose={onClose}
      onDismiss={onDismiss}
      {...(isWeb ? { 'aria-labelledby': titleId } : null)}
    >
      {/* Preserve quest-share's viewport compensation (e7794e549): a classic
          scrollbar can narrow the RNW Modal container and offset its contents. */}
      <View style={[styles.root, isWeb && styles.webFadeIn, isWeb && viewportWidth > 0 && { width: viewportWidth }, centered ? styles.centered : sheetRootInsets, centered && centeredInsets]} testID="bottom-sheet-root" {...(isWeb ? WEB_ROOT_PROPS : null)}>
        {/* Web: подложка только для указателя. Кнопкой она стала бы первым
            фокусом окна; с клавиатуры закрывают Escape и ✕ (#4082). */}
        {isWeb ? (
          <View
            aria-hidden
            style={[styles.backdrop, centered && styles.dialogBackdrop]}
            testID="bottom-sheet-backdrop"
            {...{ onClick: onClose }}
          />
        ) : (
          <Pressable
            accessibilityLabel={centered ? undefined : i18nT('shared:components.ui.ActionListSheet.zakryt_menyu_deystviy_85947952')}
            accessibilityRole={centered ? undefined : 'button'}
            accessible={!centered}
            importantForAccessibility={centered ? 'no' : undefined}
            onPress={onClose}
            style={[styles.backdrop, centered && styles.dialogBackdrop]}
            testID="bottom-sheet-backdrop"
          />
        )}
        {keyboardAware && !isWeb ? (
          <KeyboardAvoidingContainer
            style={[styles.keyboardContainer, centered && styles.centeredKeyboardContainer]}
            pointerEvents="box-none"
            testID="bottom-sheet-keyboard-container"
          >
            {panel}
          </KeyboardAvoidingContainer>
        ) : panel}
        {modalContent}
      </View>
    </Modal>
  )

  if (isWeb) return sheet

  return (
    <View
      collapsable={false}
      onResponderTerminationRequest={keepTouch}
      onStartShouldSetResponder={claimTouch}
      style={styles.touchBoundary}
      testID="bottom-sheet-touch-boundary"
    >
      {sheet}
    </View>
  )
}

const createStyles = (colors: ThemedColors) =>
  StyleSheet.create({
    // Нулевой абсолютный узел: в раскладке потребителя не участвует (ни размера,
    // ни `gap`), как и сам хост Modal.
    touchBoundary: {
      position: 'absolute',
      width: 0,
      height: 0,
    },
    root: {
      flex: 1,
      justifyContent: 'flex-end',
    },
    webFadeIn: Platform.select<ViewStyle>({
      web: webViewStyle({
        animationKeyframes: { '0%': { opacity: 0 }, '100%': { opacity: 1 } },
        animationDuration: '250ms',
        animationTimingFunction: 'cubic-bezier(0.215, 0.61, 0.355, 1)',
      }),
      default: {},
    }),
    keyboardContainer: {
      flex: 1,
      justifyContent: 'flex-end',
    },
    backdrop: {
      ...StyleSheet.absoluteFill,
      backgroundColor: 'rgba(15, 23, 42, 0.28)',
    },
    panel: {
      paddingHorizontal: 16,
      paddingTop: 8,
      paddingBottom: PANEL_PADDING_BOTTOM,
      borderTopLeftRadius: 18,
      borderTopRightRadius: 18,
      backgroundColor: colors.surface,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.borderLight,
      maxHeight: '72%',
      ...Platform.select({
        web: { boxShadow: '0 -12px 34px rgba(15,23,42,0.16)' },
      }),
    },
    centered: {
      justifyContent: 'center',
      alignItems: 'center',
    },
    centeredKeyboardContainer: {
      alignSelf: 'stretch',
      alignItems: 'center',
      justifyContent: 'center',
    },
    centeredPanel: {
      width: '100%',
      maxWidth: 600,
      maxHeight: '100%',
      padding: DESIGN_TOKENS.spacing.md,
      paddingTop: DESIGN_TOKENS.spacing.md,
      borderRadius: DESIGN_TOKENS.radii.xl,
      ...Platform.select({
        web: { boxShadow: DESIGN_TOKENS.shadows.modal },
      }),
    },
    dialogBackdrop: { backgroundColor: colors.overlay },
    dialogTitle: { fontSize: 18, lineHeight: 24 },
    scrollBody: { flexGrow: 0, flexShrink: 1 },
    header: {
      flexShrink: 0,
      paddingBottom: 4,
    },
    handle: {
      alignSelf: 'center',
      width: 42,
      height: 4,
      borderRadius: 999,
      backgroundColor: colors.borderLight,
      marginBottom: 10,
    },
    headerRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      marginBottom: 8,
    },
    title: {
      flex: 1,
      fontSize: 15,
      lineHeight: 20,
      fontWeight: '800',
      color: colors.text,
    },
    closeBtn: {
      width: 44,
      height: 44,
      borderRadius: 999,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.backgroundSecondary,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.borderLight,
    },
    closeBtnPressed: {
      backgroundColor: colors.backgroundSecondary,
      ...Platform.select({ web: { transform: 'scale(0.99)' } }),
    },
  })

export default BottomSheet
