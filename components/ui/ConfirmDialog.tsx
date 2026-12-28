import React, { useRef, useEffect, useLayoutEffect, useMemo, useState, useCallback } from 'react';
import { Dialog, Portal } from '@/ui/paper';
import { type ViewInstance, Modal, Text, StyleSheet, Platform, ScrollView, View } from 'react-native';
import type { LayoutChangeEvent, ViewStyle } from 'react-native';
import Button from '@/components/ui/Button';
import ButtonGroup from '@/components/ui/ButtonGroup';
import { useFocusTrap } from '@/hooks/useFocusTrap';
import { DESIGN_TOKENS } from '@/constants/designSystem';
import { useThemedColors } from '@/hooks/useTheme';
import { useResponsive } from '@/hooks/useResponsive';
import { translate as i18nT } from '@/i18n'
import { webAccessibilityProps } from '@/utils/webProps'
import { isPhoneLayout } from '@/utils/phoneLayout';


type ConfirmDialogProps = {
    visible: boolean;
    onClose: () => void;
    onConfirm: () => void;
    title?: string;
    message?: string;
    confirmText?: string;
    confirmDisabled?: boolean;
    cancelText?: string;
    confirmTestID?: string;
    cancelTestID?: string;
};

const activeWebConfirmDialogs: object[] = [];

// Две строки предупреждения. Ниже этой высоты flex забирал всё у сообщения,
// и прокручивать было нечего (#5361). Обычное короткое сообщение после замера
// садится по тексту и пустую строку не держит.
export const CONFIRM_DIALOG_MESSAGE_LINE_HEIGHT = 22
export const CONFIRM_DIALOG_MESSAGE_MIN_HEIGHT = CONFIRM_DIALOG_MESSAGE_LINE_HEIGHT * 2
// Низкое окно приёмки: Android 360, web 130–150, iPad ~486. Выше — прежние поля.
export const CONFIRM_DIALOG_SHORT_WINDOW_HEIGHT = 520

export const confirmDialogUsesShortChrome = (windowHeight: number) =>
  windowHeight > 0 && windowHeight <= CONFIRM_DIALOG_SHORT_WINDOW_HEIGHT

/**
 * When the fixed title/message floor/buttons do not fit, scroll the whole dialog.
 * Android needs a taller window: Paper takes 88dp of vertical margins from the panel.
 */
export const confirmDialogUsesWholeScroll = (windowHeight: number, web: boolean) =>
  windowHeight > 0 && windowHeight <= (web ? 180 : Platform.OS === 'android' ? 320 : 240)

export const confirmDialogMessageFloor = (contentHeight: number) => {
  if (contentHeight <= 0) return CONFIRM_DIALOG_MESSAGE_MIN_HEIGHT
  return Math.min(contentHeight, CONFIRM_DIALOG_MESSAGE_MIN_HEIGHT)
}

type ConfirmDialogChrome = {
  paddingVertical: number
  titleMarginBottom: number
  messageMarginBottom: number
  contentPaddingBottom: number
}

export const confirmDialogChrome = (short: boolean, isMobile: boolean): ConfirmDialogChrome => (
  short
    ? { paddingVertical: 4, titleMarginBottom: 0, messageMarginBottom: 0, contentPaddingBottom: 0 }
    : {
      paddingVertical: isMobile ? 16 : 20,
      titleMarginBottom: 8,
      messageMarginBottom: 20,
      contentPaddingBottom: 24,
    }
)

// ✅ FIX: Убрали forwardRef, так как Dialog не поддерживает ref напрямую
const ConfirmDialog: React.FC<ConfirmDialogProps> = ({
                                          visible,
                                          onClose,
                                          onConfirm,
                                          title = i18nT('shared:components.ui.ConfirmDialog.podtverzhdenie_a57088b1'),
                                          message = i18nT('shared:components.ui.ConfirmDialog.vy_uvereny_chto_hotite_prodolzhit_b54d78d2'),
                                          confirmText = i18nT('common:action.delete'),
                                          confirmDisabled = false,
                                          cancelText = i18nT('common:action.cancel'),
                                          confirmTestID,
                                          cancelTestID,
                                      }) => {
    const dialogRef = useRef<HTMLElement>(null);
    const cancelButtonRef = useRef<HTMLElement>(null);
    const escapeOwnerRef = useRef({});
    const onCloseRef = useRef(onClose);
    onCloseRef.current = onClose;
    const { width, height, isPhone, isLargePhone } = useResponsive();
    const isMobile = isPhoneLayout({ width, isPhone, isLargePhone });
    const colors = useThemedColors();

    // ✅ УЛУЧШЕНИЕ: Динамические стили в зависимости от темы
    const styles = useMemo(() => createStyles(colors), [colors]);

    // #1862: без ограничения по высоте длинное `message` (перечень в гейте
    // #1834, крупный системный шрифт, Dynamic Type) раздувало бокс выше окна:
    // верх уезжал за край экрана, а блок кнопок — за нижний, и подтвердить или
    // отменить действие было нечем. Высоту режем вьюпортом, переполнение
    // отдаём прокрутке сообщения, кнопки остаются закреплёнными.
    const shortChrome = confirmDialogUsesShortChrome(height)
    const wholeScroll = confirmDialogUsesWholeScroll(height, Platform.OS === 'web')
    const chrome = confirmDialogChrome(shortChrome, isMobile)
    const [messageContentHeight, setMessageContentHeight] = useState(0)
    const messageFloor = confirmDialogMessageFloor(messageContentHeight)
    const dialogSizing = useMemo<ViewStyle>(() => {
        const padding = {
            paddingVertical: chrome.paddingVertical,
            paddingHorizontal: isMobile ? 20 : 24,
        };
        if (Platform.OS !== 'web') {
            // Размеры на native — числа от окна, а не проценты. `Surface` из Paper
            // на iOS рисует диалог двумя слоями и делит наш `style`: `width` и
            // `flexShrink` достаются внешнему слою, а `maxWidth`, `maxHeight` и
            // поля — внутреннему. Проценты внутреннего слоя считались уже от
            // внешнего (0,95 × 0,95 ширины и 0,85 от высоты самого диалога):
            // внутренняя панель выходила ниже содержимого, и сообщение сжималось
            // до одной строки внутри «карточки в карточке». Число у обоих слоёв
            // одно, поэтому `maxWidth` здесь не нужен — потолок уже в ширине. Оба
            // размера берём из `useResponsive`: он следит и за сменой одной высоты
            // окна (разделённый экран), как раньше следил процент.
            return {
                width: Math.round(isMobile ? width * 0.95 : Math.min(width * 0.9, 380)),
                // Родитель — absoluteFill-обёртка Paper без собственного отступа.
                maxHeight: Math.round(height * 0.85),
                // Потолка одного мало: на Android Paper добавляет диалогу
                // `marginVertical: 44` (Dialog.tsx), и `0.85H + 88` перерастает H на
                // низких окнах (телефон в альбомной, H≈369dp). Отрицательный запас
                // Yoga снимает сжатием.
                flexShrink: 1,
                ...padding,
            };
        }
        return {
            width: isMobile ? '95%' : '90%',
            maxWidth: isMobile ? '95%' : 380,
            // Отступ от краёв уже даёт `webBackdrop`; бокс заперт `max-height`,
            // отрицательного запаса не возникает, и `flexShrink` здесь инертен.
            maxHeight: '100%',
            flexShrink: 1,
            ...padding,
        };
    }, [chrome.paddingVertical, isMobile, width, height]);

    // Гейт остановки Tab: `focusable` даёт `tabindex="0"`, а `useFocusTrap`
    // подхватывает всё с tabindex в свой цикл. Безусловный focusable добавил бы
    // лишний шаг Tab каждому подтверждению приложения — а прокручивать в
    // однострочном сообщении нечего. Поэтому меряем реальное переполнение:
    // фокусируемой и регионом для скринридера область становится только тогда,
    // когда есть что прокручивать.
    const [messageOverflows, setMessageOverflows] = useState(false);
    const messageViewportRef = useRef(0);
    const messageContentRef = useRef(0);
    const syncMessageOverflow = useCallback(() => {
        const viewport = messageViewportRef.current;
        // Дробные высоты RNW дают ложное переполнение на пиксель.
        setMessageOverflows(viewport > 0 && messageContentRef.current > viewport + 1);
    }, []);
    const handleMessageLayout = useCallback((event: LayoutChangeEvent) => {
        messageViewportRef.current = event.nativeEvent.layout.height;
        syncMessageOverflow();
    }, [syncMessageOverflow]);
    const handleMessageContentSize = useCallback((_width: number, contentHeight: number) => {
        messageContentRef.current = contentHeight;
        setMessageContentHeight((current) => (current === contentHeight ? current : contentHeight));
        syncMessageOverflow();
    }, [syncMessageOverflow]);

    const messageBlock = (
        <ScrollView
            testID="confirm-dialog-message"
            style={[
                styles.messageScroll,
                { minHeight: messageFloor, marginBottom: chrome.messageMarginBottom },
            ]}
            onLayout={handleMessageLayout}
            onContentSizeChange={handleMessageContentSize}
            focusable={messageOverflows}
            {...(messageOverflows
                ? Platform.select({
                    web: webAccessibilityProps({
                        role: 'region',
                        'aria-label': title,
                    }),
                })
                : null)}
        >
            <Text
                style={styles.dialogText}
                {...Platform.select({
                    web: webAccessibilityProps({
                        id: 'dialog-message',
                    }),
                })}
            >
                {message}
            </Text>
        </ScrollView>
    );

    // ✅ УЛУЧШЕНИЕ: Focus trap для модального окна
    useFocusTrap(dialogRef, {
        enabled: visible && Platform.OS === 'web',
        // In the extreme case the first focusable node is the scroll region,
        // so opening the dialog starts at its warning, not below at the buttons.
        initialFocus: wholeScroll ? undefined : cancelButtonRef,
    });

    // RNW Modal закрывается на document.keyup. Перехватываем Escape в capture-
    // фазе, пока confirm ещё смонтирован: иначе тот же keyup дойдёт до вложенной
    // DateEditor Modal и закроет оба слоя.
    useEffect(() => {
        if (!visible || Platform.OS !== 'web') return;

        const escapeOwner = escapeOwnerRef.current;
        activeWebConfirmDialogs.push(escapeOwner);

        const handleEscape = (e: KeyboardEvent) => {
            if (e.key !== 'Escape' || activeWebConfirmDialogs.at(-1) !== escapeOwner) return;

            e.preventDefault();
            e.stopPropagation();
            e.stopImmediatePropagation();
            onCloseRef.current();
        };

        document.addEventListener('keyup', handleEscape, true);
        return () => {
            document.removeEventListener('keyup', handleEscape, true);
            const dialogIndex = activeWebConfirmDialogs.lastIndexOf(escapeOwner);
            if (dialogIndex >= 0) activeWebConfirmDialogs.splice(dialogIndex, 1);
        };
    }, [visible]);

    // Отмена и подтверждение стоят в один ряд на любой ширине: на телефоне делят
    // его поровну, на широком экране прижаты вправо по ширине подписи.
    const actions = (
        <ButtonGroup
            align="end"
            fill={isMobile}
            size={isMobile ? 'sm' : 'md'}
            style={Platform.OS === 'web' ? undefined : styles.actionGroup}
        >
            <Button
                ref={cancelButtonRef as unknown as React.Ref<ViewInstance>}
                variant="ghost"
                label={cancelText}
                onPress={onClose}
                testID={cancelTestID}
                accessibilityLabel={cancelText}
            />
            <Button
                variant="danger"
                label={confirmText}
                onPress={confirmDisabled ? undefined : onConfirm}
                disabled={confirmDisabled}
                testID={confirmTestID}
                accessibilityLabel={confirmText}
            />
        </ButtonGroup>
    );

    // At very low heights the ordinary fixed chrome alone can exceed the
    // inner viewport. One scroll owner keeps warning AND actions reachable;
    // do not nest the message ScrollView or focus a hidden offscreen button.
    const wholeDialogContent = wholeScroll ? (
        <ScrollView
            testID="confirm-dialog-scroll-all"
            style={styles.wholeDialogScroll}
            contentContainerStyle={styles.wholeDialogScrollContent}
            focusable={Platform.OS === 'web'}
            {...Platform.select({ web: webAccessibilityProps({ role: 'region', 'aria-label': title }) })}
        >
            <Text style={styles.dialogTitle} {...Platform.select({ web: webAccessibilityProps({ id: 'dialog-title' }) })}>{title}</Text>
            <Text style={styles.dialogText} {...Platform.select({ web: webAccessibilityProps({ id: 'dialog-message' }) })}>{message}</Text>
            <View style={Platform.OS === 'web' ? undefined : styles.dialogActions}>{actions}</View>
        </ScrollView>
    ) : null;

    if (Platform.OS === 'web') {
        // Join the RNW modal stack instead of portaling into the parent dialog.
        // A parent DateEditor Modal otherwise stays `active`, keeps its focus
        // trap, and still handles Escape on keyup. A stacked confirm makes the
        // parent inactive so one Escape closes only this dialog.
        const content = visible ? (
            <View style={styles.webPortalRoot}>
                <View style={styles.webBackdrop}>
                    <View
                        ref={dialogRef as unknown as React.Ref<ViewInstance>}
                        testID="confirm-dialog"
                        style={[styles.dialog, dialogSizing]}
                    >
                        {wholeScroll ? wholeDialogContent : <>
                        <Text
                            style={[styles.dialogTitle, { marginBottom: chrome.titleMarginBottom }]}
                            {...Platform.select({
                                web: webAccessibilityProps({
                                    id: 'dialog-title',
                                }),
                            })}
                        >
                            {title}
                        </Text>
                        {messageBlock}

                        {actions}
                        </>}
                    </View>
                </View>
            </View>
        ) : null;

        return (
            <Modal
                visible={visible}
                transparent
                animationType="none"
                onRequestClose={onClose}
                {...Platform.select({
                    web: webAccessibilityProps({
                        'aria-labelledby': 'dialog-title',
                        'aria-describedby': 'dialog-message',
                    }),
                })}
            >
                {content}
            </Modal>
        );
    }

    return (
        <Portal>
            <Dialog 
                visible={visible} 
                onDismiss={onClose} 
                testID="confirm-dialog"
                style={[styles.dialog, dialogSizing]}
                {...Platform.select({
                    web: webAccessibilityProps({
                        role: 'dialog',
                        'aria-modal': true,
                        'aria-labelledby': 'dialog-title',
                        'aria-describedby': 'dialog-message',
                    }),
                })}
            >
                {wholeScroll ? wholeDialogContent : null}
                {!wholeScroll ? <Dialog.Title
                    style={[styles.dialogTitle, { marginBottom: chrome.titleMarginBottom }]}
                    {...Platform.select({
                        web: webAccessibilityProps({
                            id: 'dialog-title',
                        }),
                    })}
                >
                    {title}
                </Dialog.Title> : null}
                {!wholeScroll ? <Dialog.Content style={[styles.dialogContent, { minHeight: messageFloor, paddingBottom: chrome.contentPaddingBottom }]}>
                    {messageBlock}
                </Dialog.Content> : null}
                {!wholeScroll ? <Dialog.Actions style={styles.dialogActions}>
                    {actions}
                </Dialog.Actions> : null}
            </Dialog>
        </Portal>
    );
};

export default React.memo(ConfirmDialog);

type MenuKeyboardItemRole = 'menuitem' | 'radio'

type MenuKeyboardProps = {
  panel: HTMLElement
  returnFocusRef?: React.RefObject<HTMLElement | null>
  itemRole: MenuKeyboardItemRole
  onDismiss: () => void
}

const MENU_OWN_ITEM_SELECTOR = {
  menuitem: '[role="menuitem"], [role="menuitemradio"], [role="menuitemcheckbox"], a[href], [role="link"], button, [role="button"]',
  radio: '[role="radio"]',
} as const

const languagePreferenceMenuSelector = '[data-testid="header-language-preference-menu"][role="menu"]'
const isLanguagePreferenceItem = (item: Element) => Boolean(item.closest(languagePreferenceMenuSelector))

const menuItemIsPainted = (element: HTMLElement, panel: HTMLElement) => {
  const view = element.ownerDocument.defaultView
  for (let current: HTMLElement | null = element; current; current = current.parentElement) {
    const styles = view?.getComputedStyle(current)
    if (styles?.display === 'none' || styles?.visibility === 'hidden') return false
    if (current === panel) break
  }
  return true
}

/** Пункты, по которым ходят стрелки. Чужой radiogroup (тема в меню аккаунта) не входит. */
export const menuOwnItems = (panel: HTMLElement, itemRole: MenuKeyboardItemRole): HTMLElement[] => {
  if (typeof panel.querySelectorAll !== 'function') return []
  const languageMenu = panel.querySelector(languagePreferenceMenuSelector)
  const items = languageMenu
    ? languageMenu.querySelectorAll<HTMLElement>('[role="menuitemradio"]')
    : panel.querySelectorAll<HTMLElement>(MENU_OWN_ITEM_SELECTOR[itemRole])
  return Array.from(items).filter((item) => {
    if (itemRole !== 'radio' && (item.getAttribute('role') === 'radio' || item.closest('[role="radiogroup"]'))) {
      return false
    }
    if ((!languageMenu && item.tabIndex < 0) || item.getAttribute('aria-disabled') === 'true') return false
    if (item.closest('[hidden], [inert], [aria-hidden="true"]')) return false
    return menuItemIsPainted(item, panel)
  })
}

const preferredMenuItem = (items: HTMLElement[]) =>
  items.find((item) => item.getAttribute('aria-checked') === 'true') ?? items[0] ?? null

const MENU_NAV_KEYS = new Set(['ArrowDown', 'ArrowUp', 'Home', 'End', 'Tab'])

const menuOwnsFocus = (target: HTMLElement, active: Element | null) =>
  active === target || (active instanceof Node && target.contains(active))

/**
 * Клавиатура общего меню. Живёт в этом модуле, а не в новом файле: ConfirmDialog
 * уже грузится отдельным чанком из eager-хоста. Новый async-модуль с границы
 * главной сдвигает числовые id Metro (#3523) и чужой чанк перескакивает
 * округлённый brotli-порог. Фокус при открытии — на отмеченном пункте, иначе
 * на первом своём. Стрелки не заходят в чужой radiogroup.
 */
export function MenuKeyboard({ panel, returnFocusRef, itemRole, onDismiss }: MenuKeyboardProps) {
  const initialFocusRef = useRef<HTMLElement | null>(null)
  const panelRef = useRef<HTMLElement | null>(panel)
  const onDismissRef = useRef(onDismiss)
  const userMovedRef = useRef(false)
  panelRef.current = panel
  onDismissRef.current = onDismiss

  useLayoutEffect(() => {
    if (!panel?.addEventListener) return
    userMovedRef.current = false
    initialFocusRef.current = preferredMenuItem(menuOwnItems(panel, itemRole))

    const markIntent = (event: Event) => {
      if (!panel.isConnected) return
      if (event.type === 'keydown') {
        if (MENU_NAV_KEYS.has((event as KeyboardEvent).key)) userMovedRef.current = true
        return
      }
      if (panel.contains(event.target as Node)) userMovedRef.current = true
    }
    const doc = panel.ownerDocument
    doc.addEventListener('keydown', markIntent, true)
    doc.addEventListener('pointerdown', markIntent, true)
    doc.addEventListener('mousedown', markIntent, true)
    return () => {
      doc.removeEventListener('keydown', markIntent, true)
      doc.removeEventListener('pointerdown', markIntent, true)
      doc.removeEventListener('mousedown', markIntent, true)
    }
  }, [itemRole, panel])

  const dismissLanguageMenuOnTab = React.useCallback((event: KeyboardEvent) => {
    const currentPanel = panelRef.current
    if (!(event.target instanceof Element) || !currentPanel?.contains(event.target)
      || !isLanguagePreferenceItem(event.target)) return null
    return onDismissRef.current
  }, [])

  useFocusTrap(panelRef, {
    enabled: true,
    initialFocus: initialFocusRef,
    returnFocus: returnFocusRef,
    onTabExit: dismissLanguageMenuOnTab,
  })

  useLayoutEffect(() => {
    if (!panel) return
    let correcting = false
    const assertOwnFocus = () => {
      if (userMovedRef.current || correcting || !panel.isConnected) return
      const target = preferredMenuItem(menuOwnItems(panel, itemRole))
      initialFocusRef.current = target
      if (!target) return
      const active = panel.ownerDocument.activeElement
      if (menuOwnsFocus(target, active)) return
      correcting = true
      target.focus()
      correcting = false
    }
    assertOwnFocus()
    const doc = panel.ownerDocument
    doc.addEventListener('focusin', assertOwnFocus)
    let inner = 0
    const outer = window.requestAnimationFrame(() => {
      assertOwnFocus()
      inner = window.requestAnimationFrame(assertOwnFocus)
    })
    return () => {
      doc.removeEventListener('focusin', assertOwnFocus)
      window.cancelAnimationFrame(outer)
      window.cancelAnimationFrame(inner)
    }
  }, [itemRole, panel])

  useLayoutEffect(() => {
    const handleKey = (event: KeyboardEvent) => {
      if (!panel.isConnected) return
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        onDismissRef.current()
        return
      }
      if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp' && event.key !== 'Home' && event.key !== 'End') return
      // An embedded settings radio group owns arrows while focus is inside it.
      if (itemRole !== 'radio' && event.target instanceof Element
        && panel.contains(event.target) && event.target.closest('[role="radiogroup"]')) return
      const items = menuOwnItems(panel, itemRole)
      if (items.length === 0) return
      event.preventDefault()
      event.stopPropagation()
      const active = panel.ownerDocument.activeElement
      const current = items.findIndex((item) => menuOwnsFocus(item, active))
      if (event.key === 'Home') items[0].focus()
      else if (event.key === 'End') items[items.length - 1].focus()
      else if (event.key === 'ArrowDown') items[(current + 1) % items.length].focus()
      else items[(current <= 0 ? items.length : current) - 1].focus()
    }
    const doc = panel.ownerDocument
    doc.addEventListener('keydown', handleKey, true)
    return () => doc.removeEventListener('keydown', handleKey, true)
  }, [itemRole, panel])

  return null
}

const createStyles = (colors: ReturnType<typeof useThemedColors>) => StyleSheet.create({
    webPortalRoot: {
        flex: 1,
    },
    webBackdrop: {
        flex: 1,
        justifyContent: 'center',
        alignItems: 'center',
        backgroundColor: colors.overlay,
        padding: DESIGN_TOKENS.spacing.md,
    },
    dialog: {
        alignSelf: 'center',
        backgroundColor: colors.surface,
        borderRadius: DESIGN_TOKENS.radii.lg,
        ...DESIGN_TOKENS.shadowsNative.medium,
        // ✅ УЛУЧШЕНИЕ: Убрана граница, используется только тень
        ...Platform.select({
            web: {
                boxShadow: DESIGN_TOKENS.shadows.modal,
            },
        }),
    },
    dialogTitle: {
        fontWeight: '600',
        fontSize: 18,
        color: colors.text,
    },
    dialogText: {
        fontSize: 16,
        lineHeight: CONFIRM_DIALOG_MESSAGE_LINE_HEIGHT,
        color: colors.textMuted,
    },
    // Единственный сжимаемый блок диалога: заголовок и кнопки держат свою
    // высоту (`flexShrink: 0` по умолчанию в RN), переполнение уходит сюда.
    // Нижняя граница — у сообщения (`minHeight`), не здесь: иначе короткая
    // строка раздувает Paper-обёртку.
    dialogContent: {
        flexShrink: 1,
    },
    // contentContainer трогать не нужно: базовый стиль ScrollView задаёт
    // flexGrow/flexShrink самому скроллеру, а его внутренний контейнер и в RN,
    // и в react-native-web остаётся flexGrow: 0 / flexShrink: 0 — растянуть или
    // сжать текст ему нечем.
    messageScroll: {
        flexShrink: 1,
    },
    wholeDialogScroll: {
        flexShrink: 1,
        minHeight: 0,
    },
    wholeDialogScrollContent: {
        gap: 4,
    },
    // Штатные боковые поля Paper (24) на телефоне 320dp оставляли ряду ~216dp: «Отмена» +
    // «Подтвердить» (231dp по оценке) вставали в две строки. С полем 16 пара помещается.
    dialogActions: {
        paddingHorizontal: DESIGN_TOKENS.spacing.md,
    },
    // Только native: `Dialog.Actions` — ряд, и группе нужна вся его ширина. На web
    // родитель группы — столбец диалога, где `flexShrink` сжимал бы кнопки по высоте
    // при длинном сообщении.
    actionGroup: {
        flexGrow: 1,
        flexShrink: 1,
    },
});
