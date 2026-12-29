import React, { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native"
import Feather from '@expo/vector-icons/Feather';
import type { TravelSectionLink } from "@/components/travel/sectionLinks"
import { useThemedColors } from "@/hooks/useTheme" // ✅ РЕДИЗАЙН: Темная тема
import { useResponsive } from "@/hooks/useResponsive"
import { DESIGN_TOKENS, NATIVE_SHADOW_COLOR } from "@/constants/designSystem"
import { useTravelSectionsStore } from "@/stores/travelSectionsStore"
import { translate as i18nT } from '@/i18n'
import { requestArticleReadingSearch } from '@/components/travel/reading/articleReadingSearchRequest'
import { isActualPublicArticleReadingPath, type PublicArticleReadingTarget } from '@/components/travel/reading/articleReadingPublicPath'


type Props = {
  links: TravelSectionLink[]
  activeSection: string
  onNavigate: (key: string) => void
  testID?: string
  readingTarget?: PublicArticleReadingTarget
}

type GroupKey = "main" | "location" | "extra"
type PressEvent = { stopPropagation?: () => void }

const GROUP_LABELS: Record<GroupKey, string> = {
  get main() { return i18nT('travel:components.travel.TravelSectionsSheet.group.main') },
  get location() { return i18nT('travel:components.travel.TravelSectionsSheet.group.location') },
  get extra() { return i18nT('travel:components.travel.TravelSectionsSheet.group.extra') },
}

const PANEL_RADIUS = DESIGN_TOKENS.radii.lg
const CONTROL_RADIUS = DESIGN_TOKENS.radii.sm
const CONTROL_SIZE = 40

const getGroupKey = (key: string): GroupKey => {
  if (
    key === "gallery" ||
    key === "video" ||
    key === "description" ||
    key === "recommendation" ||
    key === "plus" ||
    key === "minus" ||
    key === "excursions"
  ) {
    return "main"
  }

  if (key === "map" || key === "points" || key === "near") {
    return "location"
  }

  return "extra"
}

const requestSectionOpen = (key: string) => {
  if (Platform.OS === "web" && typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("open-section", { detail: { key } }))
  }
  // Native onNavigate already owns the section transaction.
}

const TravelSectionsSheet: React.FC<Props> = ({ links, activeSection, onNavigate, testID, readingTarget }) => {
  const colors = useThemedColors() // ✅ РЕДИЗАЙН: Темная тема
  const { isMobile } = useResponsive()
  const isMobileWeb = Platform.OS === "web" && isMobile
  const canSearchArticle = Platform.OS === "web" && !!readingTarget && isActualPublicArticleReadingPath(readingTarget.path) && links.some(link => link.key === 'description')
  const [open, setOpen] = useState(false)
  const pendingOpen = useTravelSectionsStore((s) => s.pendingOpen)
  const consumeOpen = useTravelSectionsStore((s) => s.consumeOpen)
  const triggerRef = useRef<any>(null)
  const closeRef = useRef<any>(null)
  const wasOpenRef = useRef(false)
  const returnFocusRef = useRef<HTMLElement | null>(null)
  const restoreFocusRef = useRef(true)
  const openedAtRef = useRef(0)

  // Открываемся только по живому запросу из шапки и сразу его гасим: шит
  // монтируется post-LCP, и раньше свежий инстанс на новой статье принимал
  // старое значение счётчика за команду и открывал меню сам.
  useEffect(() => {
    if (!pendingOpen) return
    consumeOpen()
    if (Platform.OS === "web" && typeof document !== "undefined") {
      returnFocusRef.current = document.querySelector<HTMLElement>('[data-testid="mobile-sections-open"]')
    }
    openedAtRef.current = Date.now()
    setOpen(true)
  }, [consumeOpen, pendingOpen])


  const grouped = useMemo(() => {
    const items = links.map((l, idx) => {
      const group = getGroupKey(l.key)
      const prev = idx > 0 ? getGroupKey(links[idx - 1]!.key) : null
      const divider = prev != null && prev !== group
      const groupLabel = prev !== group ? GROUP_LABELS[group] : null
      return { ...l, divider, groupLabel }
    })
    return items
  }, [links])

  const activeLink = useMemo(
    () => links.find((link) => link.key === activeSection) ?? links[0] ?? null,
    [activeSection, links]
  )

  const handleNavigate = useCallback(
    (key: string, event?: PressEvent) => {
      event?.stopPropagation?.()
      restoreFocusRef.current = false
      setOpen(false)
      requestSectionOpen(key)
      onNavigate(key)
    },
    [onNavigate]
  )

  const handleArticleSearch = useCallback((event?: PressEvent) => {
    if (!readingTarget || !requestArticleReadingSearch(readingTarget.articleId, readingTarget.path)) return
    // One existing section transaction dismisses the modal and reveals the
    // authored body. Its reading controller consumes the scoped intent.
    handleNavigate('description', event)
  }, [handleNavigate, readingTarget])

  const handleClose = useCallback((event?: PressEvent) => {
    event?.stopPropagation?.()
    setOpen(false)
  }, [])

  const handleOpen = useCallback(() => {
    returnFocusRef.current = triggerRef.current
    openedAtRef.current = Date.now()
    setOpen(true)
  }, [])

  const handleBackdropPress = useCallback(() => {
    const elapsedMs = Date.now() - openedAtRef.current
    if (elapsedMs >= 300) setOpen(false)
  }, [])

  useEffect(() => {
    if (Platform.OS !== "web") return
    if (!open) return

    const handleKeydown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault()
        setOpen(false)
      }
    }

    document.addEventListener("keydown", handleKeydown)
    const root = document.getElementById("root")
    let madeRootInert = false
    const frame = requestAnimationFrame(() => {
      const close = closeRef.current as HTMLElement | null
      close?.focus?.()
      // RN Web portals this modal outside the app root. Keep the underlying
      // page out of sequential focus and accessibility navigation.
      if (root && close && !root.contains(close) && !root.inert) {
        root.inert = true
        madeRootInert = true
      }
    })

    return () => {
      cancelAnimationFrame(frame)
      if (root && madeRootInert) root.inert = false
      document.removeEventListener("keydown", handleKeydown)
    }
  }, [open])

  const handleDismiss = useCallback(() => {
    if (Platform.OS !== "web" || !wasOpenRef.current) return
    wasOpenRef.current = false
    const target = returnFocusRef.current
    returnFocusRef.current = null
    if (!restoreFocusRef.current) return
    requestAnimationFrame(() => {
      if (target?.isConnected && !document.activeElement?.closest('[aria-modal="true"]')) {
        target.focus()
      }
    })
  }, [])

  useEffect(() => {
    if (!open) return
    wasOpenRef.current = true
    restoreFocusRef.current = true
  }, [open])

  // ✅ РЕДИЗАЙН: Стили с поддержкой темной темы
  const styles = useMemo(
    () =>
      StyleSheet.create({
        wrapper: {
          width: "100%",
          marginBottom: DESIGN_TOKENS.spacing.md,
        },
        trigger: {
          flexDirection: "row",
          alignItems: "center",
          gap: 10,
          paddingHorizontal: 12,
          paddingVertical: 10,
          borderRadius: 14,
          backgroundColor: colors.surface,
          borderWidth: 1,
          borderColor: colors.border,
          shadowColor: NATIVE_SHADOW_COLOR,
          shadowOffset: { width: 0, height: 1 },
          shadowOpacity: 0.02,
          shadowRadius: 4,
          elevation: 1,
        },
        triggerPressed: {
          opacity: 0.92,
          transform: [{ scale: 0.99 }],
        },
        triggerText: {
          fontSize: 14,
          fontWeight: "700",
          color: colors.text,
        },
        triggerTextWrap: {
          flex: 1,
          minWidth: 0,
        },
        triggerEyebrow: {
          fontSize: 11,
          fontWeight: "700",
          color: colors.textMuted,
          textTransform: "uppercase",
          letterSpacing: 0,
          lineHeight: 14,
        },
        triggerActiveText: {
          fontSize: 14,
          fontWeight: "800",
          color: colors.text,
          lineHeight: 18,
        },
        overlay: {
          flex: 1,
          backgroundColor: colors.overlay,
          justifyContent: "flex-end",
        },
        backdrop: {
          ...StyleSheet.absoluteFill,
          zIndex: 0,
        },
        sheet: {
          backgroundColor: colors.surface,
          borderTopLeftRadius: PANEL_RADIUS,
          borderTopRightRadius: PANEL_RADIUS,
          padding: 12,
          maxHeight: "80%" as any,
          zIndex: 1,
          elevation: 2,
          borderWidth: Platform.OS === "web" ? StyleSheet.hairlineWidth : 0,
          borderColor: colors.borderLight,
          ...(Platform.OS === "web"
            ? ({
                boxShadow:
                  (colors.boxShadows as any)?.modal ?? DESIGN_TOKENS.shadows.modal,
                // Живой backdrop-filter убивает мобильный GPU при выезде шита и всё равно
                // невидим под непрозрачным surface — оставляем блюр только на десктопе (CLAUDE.md, правило #2).
                ...(isMobileWeb
                  ? null
                  : {
                      backdropFilter: "blur(18px) saturate(1.05)",
                      WebkitBackdropFilter: "blur(18px) saturate(1.05)",
                    }),
              } as any)
            : null),
        },
        header: {
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          paddingHorizontal: 4,
          paddingBottom: 8,
        },
        title: {
          fontSize: 16,
          fontWeight: "800",
          color: colors.text,
        },
        closeBtn: {
          width: CONTROL_SIZE,
          height: CONTROL_SIZE,
          borderRadius: CONTROL_RADIUS,
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: colors.borderLight,
          backgroundColor: colors.backgroundSecondary,
          alignItems: 'center' as const,
          justifyContent: 'center' as const,
        },
        closeBtnPressed: {
          opacity: 0.9,
        },
        list: {
          paddingBottom: 10,
        },
        divider: {
          height: 1,
          backgroundColor: colors.border,
          marginTop: 12,
          marginBottom: 6,
        },
        groupLabel: {
          fontSize: 11,
          fontWeight: "800",
          color: colors.textMuted,
          textTransform: "uppercase",
          letterSpacing: 0,
          paddingHorizontal: 10,
          paddingTop: 8,
          paddingBottom: 4,
        },
        item: {
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          paddingVertical: 12,
          paddingHorizontal: 10,
          borderRadius: CONTROL_RADIUS,
          borderWidth: 1,
          borderColor: 'transparent',
          minHeight: 46,
        },
        itemActive: {
          backgroundColor: colors.primarySoft,
          borderColor: colors.primaryAlpha30,
        },
        itemPressed: {
          opacity: 0.92,
        },
        itemLeft: {
          flexDirection: "row",
          alignItems: "center",
          gap: 10,
          flex: 1,
          paddingRight: 10,
        },
        itemText: {
          fontSize: 14,
          fontWeight: "600",
          color: colors.text,
          flex: 1,
        },
        itemTextActive: {
          color: colors.primaryText,
          fontWeight: "800",
        },
        metaPill: {
          paddingHorizontal: 10,
          paddingVertical: 5,
          borderRadius: 999,
          backgroundColor: colors.surfaceMuted,
        },
        metaText: {
          fontSize: 14,
          fontWeight: "700",
          color: colors.textMuted,
        },
      }),
    [colors, isMobileWeb]
  )

  if (!links.length) return null

  return (
    <>
      <View testID={testID} style={styles.wrapper}>
        <Pressable
          testID="travel-sections-trigger"
          onPress={handleOpen}
          accessibilityRole="button"
          accessibilityLabel={i18nT('travel:components.travel.TravelSectionsSheet.sektsii_otkryt_spisok_sektsiy_d330c7f3')}
          ref={triggerRef}
          style={({ pressed }) => [styles.trigger, pressed && styles.triggerPressed]}
        >
          <Feather name="list" size={18} color={colors.text} />
          <View style={styles.triggerTextWrap}>
            <Text style={styles.triggerEyebrow}>{i18nT('travel:components.travel.TravelSectionsSheet.razdel_d745d694')}</Text>
            <Text style={styles.triggerActiveText} numberOfLines={1}>
              {activeLink?.label ?? i18nT('travel:components.travel.TravelSectionsSheet.sectionsFallback')}
            </Text>
          </View>
          <Feather name="chevron-down" size={20} color={colors.textMuted} />
        </Pressable>
      </View>

      <Modal
        visible={open}
        transparent
        animationType="fade"
        {...(Platform.OS === "web" ? { accessibilityLabel: i18nT('travel:components.travel.TravelSectionsSheet.razdely_f56d9925') } : {})}
        onRequestClose={() => setOpen(false)}
        onDismiss={handleDismiss}
      >
        <View style={styles.overlay}>
          <Pressable
            testID="travel-sections-overlay"
            style={styles.backdrop}
            onPress={handleBackdropPress}
          />
          <View
            testID="travel-sections-sheet"
            style={styles.sheet}
            accessibilityViewIsModal={Platform.OS !== "web"}
            accessibilityLabel={i18nT('travel:components.travel.TravelSectionsSheet.spisok_razdelov_2f7bedbe')}
            {...(Platform.OS === 'web' ? { onClick: (e: any) => e.stopPropagation() } : {})}
          >
            <View style={styles.header}>
              <Text style={styles.title}>{i18nT('travel:components.travel.TravelSectionsSheet.razdely_f56d9925')}</Text>
              <Pressable
                testID="travel-sections-close"
                onPress={handleClose}
                {...(Platform.OS === 'web' ? { onClick: handleClose } : {})}
                accessibilityRole="button"
                accessibilityLabel={i18nT('common:action.close')}
                ref={closeRef}
                style={({ pressed }) => [styles.closeBtn, pressed && styles.closeBtnPressed]}
              >
                <Feather name="x" size={20} color={colors.text} />
              </Pressable>
            </View>

            <ScrollView
              contentContainerStyle={styles.list}
              showsVerticalScrollIndicator={Platform.OS === "web"}
            >
              {canSearchArticle ? (
                <Pressable
                  testID="travel-sections-search-article"
                  onPress={handleArticleSearch}
                  accessibilityRole="button"
                  accessibilityLabel={i18nT('travel:readingTools.find')}
                  style={({ pressed }) => [styles.item, pressed && styles.itemPressed, { minHeight: 44 }]}
                >
                  <View style={styles.itemLeft}>
                    <Feather name="search" size={18} color={colors.textMuted} />
                    <Text style={styles.itemText}>{i18nT('travel:readingTools.find')}</Text>
                  </View>
                </Pressable>
              ) : null}
              {grouped.map(({ key, icon, label, meta, divider, groupLabel }) => {
                const isActive = key === activeSection
                return (
                  <React.Fragment key={key}>
                    {divider ? <View style={styles.divider} /> : null}
                    {groupLabel ? <Text style={styles.groupLabel}>{groupLabel}</Text> : null}
                    <Pressable
                      testID={`travel-sections-item-${key}`}
                      onPress={(event) => handleNavigate(key, event as PressEvent)}
                      {...(Platform.OS === 'web' ? { onClick: (event: PressEvent) => handleNavigate(key, event) } : {})}
                      accessibilityRole="button"
                      accessibilityLabel={label}
                      accessibilityState={{ selected: isActive }}
                      style={({ pressed }) => [
                        styles.item,
                        isActive && styles.itemActive,
                        pressed && styles.itemPressed,
                      ]}
                    >
                      <View style={styles.itemLeft}>
                        <Feather
                          name={icon as any}
                          size={18}
                          color={isActive ? colors.text : colors.textMuted}
                        />
                        <Text style={[styles.itemText, isActive && styles.itemTextActive]} numberOfLines={1}>
                          {label}
                        </Text>
                      </View>
                      {meta ? (
                        <View style={styles.metaPill}>
                          <Text style={styles.metaText}>{meta}</Text>
                        </View>
                      ) : null}
                    </Pressable>
                  </React.Fragment>
                )
              })}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </>
  )
}

export default React.memo(TravelSectionsSheet)
