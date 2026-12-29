import { memo, useCallback, useEffect, useRef } from 'react'
import { Platform, Pressable, View, type GestureResponderEvent } from 'react-native'
import Feather from '@expo/vector-icons/Feather'

import { Text } from '@/ui/paper'
import type { TravelSectionLink } from '@/components/travel/sectionLinks'
import { webLinkPressProps } from '@/components/ui/webLinkPressProps'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import { useThemedColors } from '@/hooks/useTheme'
import { webViewKeyboardProps } from '@/utils/webProps'
import { focusQuickJumpTarget, captureArticleAtFallbackActivation } from '../../details/quickJumpFocus'

import { webOnly } from '../helpers'
import { createStyles } from '../styles'

type NavRowProps = {
  link: TravelSectionLink
  showDividerAbove: boolean
  active: boolean
  isTablet: boolean
  textColor: string
  mutedText: string
  colors: ReturnType<typeof useThemedColors>
  styles: ReturnType<typeof createStyles>
  onPress: (key: string, permalink?: boolean) => void
}

export const NavRow = memo(function NavRow({
  link,
  showDividerAbove,
  active,
  isTablet,
  textColor,
  mutedText,
  colors,
  styles,
  onPress,
}: NavRowProps) {
  const { key, icon, label, meta } = link
  const iconSize = (Platform.OS === 'web') && isTablet ? 20 : 18
  const permalink = Platform.OS === 'web' && (key === 'map' || key === 'comments')
  const cancelFocusRef = useRef<(() => void) | undefined>(undefined)
  const lastTriggerAt = useRef(0)
  useEffect(() => () => cancelFocusRef.current?.(), [])
  const activate = useCallback((keyboard = false, activationKey?: 'Enter' | ' ', initiatingOrigin?: HTMLElement, detailZero = false) => {
    const atDocumentFallback = detailZero && !activationKey && initiatingOrigin
      ? captureArticleAtFallbackActivation(initiatingOrigin) : undefined
    // RNW may deliver both keyboard and synthesized press for one activation.
    // Preserve the actual permalink handler (including modified clicks).
    const now = Date.now()
    const duplicate = Platform.OS === 'web' && now - lastTriggerAt.current < 250
    if (!duplicate) {
      lastTriggerAt.current = now
      cancelFocusRef.current?.()
      cancelFocusRef.current = undefined
      onPress(key, permalink || undefined)
    }
    if (Platform.OS === 'web' && keyboard && (!['map', 'points', 'comments'].includes(key) || initiatingOrigin) && (!duplicate || activationKey || !cancelFocusRef.current)) {
      cancelFocusRef.current?.()
      cancelFocusRef.current = focusQuickJumpTarget(key, activationKey, initiatingOrigin, atDocumentFallback)
    }
  }, [key, onPress, permalink])
  const handlePress = useCallback((event?: GestureResponderEvent) => {
    const native = event?.nativeEvent as unknown as {detail?: number; key?: string} | undefined
    const activationKey = native?.key === 'Enter' || native?.key === ' ' ? native.key : undefined
    activate(Platform.OS === 'web' && (native?.detail === 0 || !!activationKey), activationKey,
      typeof HTMLElement !== 'undefined' && event?.currentTarget instanceof HTMLElement ? event.currentTarget : undefined, native?.detail === 0)
  }, [activate])
  const linkProps = permalink ? {
    ...webLinkPressProps({ href: `#${key}`, navigate: handlePress }),
    // Keep webLinkPressProps' native-link modifier/defaultPrevented policy;
    // pass the accepted event through to detect a synthetic AT click.
    onPress: (event: GestureResponderEvent) => webLinkPressProps({
      href: `#${key}`, navigate: () => handlePress(event),
    }).onPress?.(event),
  } : { onPress: handlePress }
  const keyProps = webViewKeyboardProps({ onKeyDown: event => {
    if (event.target !== event.currentTarget || (event.key !== 'Enter' && event.key !== ' ') ||
        event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
    event.preventDefault()
    if (!event.repeat) activate(true, event.key, event.currentTarget instanceof HTMLElement ? event.currentTarget : undefined)
  } })

  return (
    <>
      {showDividerAbove && <View style={styles.linkDivider} />}
      <Pressable
        style={({ pressed }) => [
          styles.link,
          active && styles.linkActive,
          pressed && styles.linkPressed,
        ]}
        {...linkProps}
        {...keyProps}
        android_ripple={{ color: colors.primarySoft }}
        accessibilityRole={permalink ? 'link' : 'button'}
        accessibilityLabel={label}
        // Маркеры hover-правил сайдбара в `app/global.css` — только через `dataSet`:
        // сырой `data-*` react-native-web до DOM не пропускает (#2032). Активный
        // пункт CSS узнаёт по `aria-current`.
        {...webOnly({
          dataSet: { sidebarLink: 'true' },
          'aria-pressed': permalink ? undefined : active,
          'aria-current': active ? 'location' : undefined,
          role: permalink ? 'link' : 'button',
          href: permalink ? `#${key}` : undefined,
          'aria-label': label,
        } as any)}
      >
        <View
          style={[
            styles.activeIndicator,
            active && styles.activeIndicatorActive,
            { pointerEvents: 'none' },
          ]}
        />
        <View style={styles.linkLeft}>
          <Feather
            name={icon as any}
            size={iconSize}
            color={active ? textColor : mutedText}
            {...webOnly({ dataSet: { sidebarLinkIcon: 'true' } })}
          />
          <Text
            style={[
              styles.linkTxt,
              isTablet && { fontSize: DESIGN_TOKENS.typography.sizes.sm },
              active && styles.linkTxtActive,
              { color: active ? textColor : mutedText },
            ]}
            {...webOnly({ dataSet: { sidebarLinkLabel: 'true' } })}
          >
            {label}
          </Text>
        </View>
        {meta ? (
          <View style={styles.linkMetaPill}>
            <Text style={[styles.linkMetaText, { color: mutedText }]}>{meta}</Text>
          </View>
        ) : null}
      </Pressable>
    </>
  )
})
