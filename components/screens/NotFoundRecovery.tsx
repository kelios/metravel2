import { useCallback } from 'react'
import { Image, Text, View } from 'react-native'
import type { Href } from 'expo-router'

import HomeHeroSearchBar from '@/components/home/HomeHeroSearchBar'
import { BOOK_IMAGES } from '@/components/home/homeHeroContent'
import LinkPressable from '@/components/ui/LinkPressable'
import { useThemedColors } from '@/hooks/useTheme'
import { translate as i18nT } from '@/i18n'
import { buildSearchQueryHref } from '@/utils/homeSearchQuery'
import { notFoundRecoveryLayout as layout } from './notFoundRecoveryLayout'

export type NotFoundRecoveryPart = 'search' | 'routes'

// #4374: три первых маршрута статического набора главной — без запроса к API,
// у всех трёх локальный кадр 3:2 и адрес статьи.
const popularRoutes = BOOK_IMAGES.slice(0, 3).filter(
  (image): image is typeof image & { href: string } => typeof image.href === 'string',
)

function NotFoundSearch() {
  const colors = useThemedColors()
  // Пустой запрос не отправляется: поле ведёт только в выдачу по запросу.
  // Документный переход, как у ссылок каталога (#3893): клиентский переход из
  // документа 404 после перезагрузки выдачи и «Назад» давал React #418.
  const handleSubmit = useCallback((rawQuery: string) => {
    const href = buildSearchQueryHref(rawQuery)
    if (href) window.location.assign(href)
  }, [])
  return (
    <View testID="not-found-search" style={layout.search}>
      {/* Ширина первого кадра неизвестна (SSR): одна высота поля на всех ширинах. */}
      <HomeHeroSearchBar colors={colors} isMobile={false} onSubmit={handleSubmit} />
    </View>
  )
}

function NotFoundPopularRoutes() {
  const colors = useThemedColors()
  return (
    <View testID="not-found-popular-routes" style={layout.popular}>
      <Text
        style={[layout.popularTitle, { color: colors.text }]}
        accessibilityRole="header"
        {...({ 'aria-level': 2 } as object)}
      >
        {i18nT('home:components.home.HomeHeroPopularSection.populyarnye_marshruty_870b269e')}
      </Text>
      <View style={layout.popularRow}>
        {popularRoutes.map((route) => (
          // Документный переход, как у ссылок каталога на этой странице.
          <LinkPressable
            key={route.href}
            href={route.href as Href}
            documentLink
            accessibilityLabel={route.title}
            style={[layout.popularCard, { borderColor: colors.border, backgroundColor: colors.surface }]}
          >
            <View testID="not-found-popular-image" style={[layout.popularImage, { backgroundColor: route.dominantColor ?? colors.surfaceMuted }]}>
              <Image
                source={route.compactSource ?? route.source}
                accessibilityLabel={route.alt}
                resizeMode="cover"
                style={layout.popularImageContent}
              />
            </View>
            <Text style={[layout.popularCardTitle, { color: colors.text }]} numberOfLines={2}>
              {route.title}
            </Text>
          </LinkPressable>
        ))}
      </View>
    </View>
  )
}

/** Отложенный блок восстановления на 404: поле поиска или три популярных маршрута. */
export default function NotFoundRecovery({ part }: { part: NotFoundRecoveryPart }) {
  return part === 'search' ? <NotFoundSearch /> : <NotFoundPopularRoutes />
}
