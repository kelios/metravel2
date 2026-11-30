import { Platform, type GestureResponderEvent } from 'react-native'

import { shouldHandleLinkClick, type LinkPressEvent } from '@/components/ui/LinkPressable'
import { normalizeExternalUrl } from '@/utils/externalLinks'

/**
 * #3500: элемент с ролью «ссылка» обязан нести настоящий `href`.
 *
 * `Pressable accessibilityRole="link"` без `href` react-native-web рендерит как
 * `<div role="link">`: адрес недоступен браузеру и экстракторам ссылок.
 * Связь этого нарушения с запросами Meta `<страница>/null` не установлена:
 * после исправления таких элементов запросы продолжились (#3500, 29.11.2026).
 *
 * `LinkPressable` (`Link asChild`) решает это для простых кнопок, но сливает
 * стиль спредом и не принимает стиль-функцию `({ pressed, hovered }) => …`.
 * Этот помощник — для такого `Pressable`: на web он кладёт `href` (RNW рендерит
 * `<a href>`) и SPA-переход без перезагрузки для обычного клика; клик с
 * модификатором и средняя кнопка уходят браузеру по `href`. На native —
 * только `onPress`.
 *
 * Guard: `scripts/guard-link-role-href.js`.
 */
export type WebLinkPressProps = {
  href?: string
  hrefAttrs?: { target: string; rel: string }
  onPress?: (event: GestureResponderEvent) => void
}

type InternalOptions = {
  /** Адрес, который видят браузер и краулер. */
  href: string
  /** Переход внутри приложения (router.push, своя логика redirect и т.п.). */
  navigate: () => void
}

type ExternalOptions = {
  href: string
  external: true
  /** Открытие на native (на web ссылку открывает браузер по `href`). */
  openNative: (url: string) => void
}

const isWeb = Platform.OS === 'web'

export function webLinkPressProps(options: InternalOptions | ExternalOptions): WebLinkPressProps {
  if ('external' in options) {
    const safeHref = normalizeExternalUrl(options.href)
    if (!safeHref) return {}
    if (!isWeb) return { onPress: () => options.openNative(safeHref) }
    return { href: safeHref, hrefAttrs: { target: '_blank', rel: 'noopener' } }
  }

  const { href, navigate } = options
  if (!isWeb) return { onPress: () => navigate() }
  return {
    href,
    onPress: (event) => {
      if (!shouldHandleLinkClick(event as unknown as LinkPressEvent)) return
      event.preventDefault()
      navigate()
    },
  }
}
