import { goBackOrReplace } from '@/utils/backNavigation'
import { Stack, router } from 'expo-router'
import type { Href } from 'expo-router'
import { Platform, ScrollView, StyleSheet } from 'react-native'
import { Suspense, useEffect, useMemo } from 'react'

import InstantSEO from '@/components/seo/LazyInstantSEO'
import { NOT_FOUND_NAVIGATION_ID } from '@/components/layout/documentView'
import Button from '@/components/ui/Button'
import ButtonGroup from '@/components/ui/ButtonGroup'
import { Text, View } from '@/components/ui/Themed'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import { useThemedColors } from '@/hooks/useTheme'
import { headingLevel1Props, webAccessibilityProps } from '@/utils/webProps'
import { translate as i18nT } from '@/i18n'
import { useLocaleRevision } from '@/i18n/useLocaleRevision'
import { lazyHydratedInPlace } from '@/utils/lazyHydratedInPlace'
import { notFoundRecoveryLayout } from './notFoundRecoveryLayout'
import type { NotFoundRecoveryPart } from './NotFoundRecovery'
import {
  takeUnknownCityHydrationPath,
  UNKNOWN_CITY_NOT_FOUND_ELEMENT_ID,
} from '@/utils/unknownCityNotFoundHydration'

// #5348: это не группа действий. Действия экрана — «Назад» и «На главную»
// в `ButtonGroup` выше. Три ссылки ниже — каталожная навигация (`role="navigation"`,
// обычный переход документом), правило ряда кнопок их не называет. Столбик остаётся.
const catalogueLinks = [
  { href: '/search', label: 'navigationStatic:constants.headerNavigation.marshruty_a87bf12a' },
  { href: '/quests', label: 'navigationStatic:breadcrumb.quests' },
  { href: '/books', label: 'books:back' },
] as const

// #4374: поиск и популярные маршруты главной — отложенный чанк. Этот экран
// статически держит `RootDocumentStack`, то есть он в `_layout` каждой страницы;
// набор главной туда не попадает. Готовый чанк гидрируется на месте, иначе
// серверная разметка ждёт его, а резерв ниже повторяет геометрию блока.
const NotFoundRecovery = lazyHydratedInPlace<{ part: NotFoundRecoveryPart }>(
  () => import('./NotFoundRecovery'),
)

function NotFoundRecoveryReserve({ part }: { part: NotFoundRecoveryPart }) {
  const locale = useLocaleRevision()
  if (part === 'search') {
    return (
      <View
        style={[notFoundRecoveryLayout.search, locale === 'en' && notFoundRecoveryLayout.searchWithExamples]}
      />
    )
  }
  return (
    <View style={notFoundRecoveryLayout.popular}>
      <View style={{ height: notFoundRecoveryLayout.popularTitle.lineHeight }} />
      <View style={notFoundRecoveryLayout.popularRow}>
        {[0, 1, 2].map((index) => (
          <View key={index} style={[notFoundRecoveryLayout.popularCard, { borderColor: 'transparent' }]}>
            <View style={notFoundRecoveryLayout.popularImage} />
            <View style={notFoundRecoveryLayout.popularCardTitle} />
          </View>
        ))}
      </View>
    </View>
  )
}

function NotFoundRecoverySlot({ part }: { part: NotFoundRecoveryPart }) {
  return (
    <Suspense fallback={<NotFoundRecoveryReserve part={part} />}>
      <NotFoundRecovery part={part} />
    </Suspense>
  )
}

// Содержимое экрана «страница не найдена», общее для catch-all маршрута
// `app/[...missing].tsx`, его web-адаптера и экранов, которые прячутся за
// фича-флагом (ассистент, #2460). Живёт вне `app/`, чтобы экраны не тянули
// route-файл со скобками в имени по относительному пути.
export function NotFoundContent() {
  const colors = useThemedColors()
  const styles = useMemo(() => createStyles(colors), [colors])
  const screenTitle = i18nT('shared:app.missing.oops_a237d9cd')
  const screenOptions = useMemo(() => ({ title: screenTitle }), [screenTitle])
  const isWeb = Platform.OS === 'web'

  // Кадр гидратации уже совпал с +not-found.html. Дальше возвращаем настоящий
  // URL города: это клиентский переход, не вторая гидратация, и редирект
  // неизвестного алиаса на /quests остаётся в лендинге (#2090 / #2107).
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return
    const deferred = takeUnknownCityHydrationPath(window as unknown as Record<string, unknown>)
    if (!deferred) return
    router.replace(deferred as Href)
  }, [])

  return (
    <>
      <Stack.Screen options={screenOptions} />
      {/*
        #1441: без canonical. Этот экран экспортируется в один статический
        `+not-found.html`, который nginx отдаёт на ЛЮБОЙ несуществующий адрес,
        поэтому build-time canonical физически не может быть self-referential —
        он был жёстко прибит к главной и давал роботам противоречивую пару
        «noindex + canonical на `/`». Страница-ошибка не является версией
        главной, а при `noindex, nofollow` canonical всё равно не учитывается.
        Клиентам с JS критический скрипт в `app/+html.tsx` проставляет
        canonical/og:url на сам запрошенный URL.
      */}
      <InstantSEO
        headKey="not-found"
        title={i18nT('shared:app.missing.stranitsa_ne_naydena_metravel_a9673114')}
        description={i18nT('shared:app.missing.stranitsa_ne_naydena_pereydite_na_glavnuyu_i_0cfdec3b')}
        robots="noindex, nofollow"
      />
      {/* #4374: с поиском и карточками блок бывает выше экрана. Центрирование
          в неподвижном контейнере выталкивало заголовок за верх без прокрутки;
          прокрутка с flexGrow центрирует, пока влезает, и листается, когда нет. */}
      <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollContent}>
        <View
          nativeID={UNKNOWN_CITY_NOT_FOUND_ELEMENT_ID}
          testID={UNKNOWN_CITY_NOT_FOUND_ELEMENT_ID}
          style={styles.container}
        >
          <Text style={styles.title} {...(isWeb ? headingLevel1Props() : undefined)}>
            {i18nT('shared:app.missing.stranitsa_ne_naydena_8663ccb9')}
          </Text>

          <Text style={styles.subtitle}>
            {i18nT('shared:app.missing.pohozhe_vy_pereshli_po_nevernoy_ssylke_ili_s_3d66babf')}</Text>

          {isWeb && <NotFoundRecoverySlot part="search" />}

          <ButtonGroup align="center" style={styles.ctaGroup}>
            <Button
              variant="ghost"
              label={i18nT('shared:app.missing.nazad_50acffff')}
              onPress={() => goBackOrReplace(router, '/')}
            />
            <Button
              variant="primary"
              label={i18nT('shared:app.missing.na_glavnuyu_58d8ad67')}
              onPress={() => router.replace('/')}
            />
          </ButtonGroup>

          {isWeb && (
            <View
              nativeID={NOT_FOUND_NAVIGATION_ID}
              style={styles.catalogueNavigation}
              {...webAccessibilityProps({
                role: 'navigation',
                'aria-label': i18nT('navigation:components.layout.AccountMenu.navigatsiya_13ffe5a4'),
              })}
            >
              {/* RN Web renders Text with href as a plain anchor. A document visit
                  keeps this HTTP 404 separate from the catalogue's browser history. */}
              {catalogueLinks.map(({ href, label }) => (
                <Text key={href} {...{ href }} style={styles.catalogueLink}>
                  {i18nT(label)}
                </Text>
              ))}
            </View>
          )}

          {isWeb && <NotFoundRecoverySlot part="routes" />}
        </View>
      </ScrollView>
    </>
  )
}

const createStyles = (colors: ReturnType<typeof useThemedColors>) => StyleSheet.create({
  scroll: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
  },
  container: {
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: DESIGN_TOKENS.spacing.xs,
  },
  title: {
    fontSize: 24,
    fontWeight: '700',
    color: colors.text,
    textAlign: 'center',
  },
  subtitle: {
    marginTop: DESIGN_TOKENS.spacing.lg,
    fontSize: 14,
    lineHeight: 20,
    color: colors.textMuted,
    textAlign: 'center',
    maxWidth: 420,
  },
  ctaGroup: {
    marginTop: DESIGN_TOKENS.spacing.lg,
  },
  catalogueNavigation: {
    marginTop: DESIGN_TOKENS.spacing.sm,
    gap: DESIGN_TOKENS.spacing.sm,
    alignItems: 'stretch',
    width: '100%',
    maxWidth: 240,
  },
  catalogueLink: {
    minHeight: 44,
    padding: DESIGN_TOKENS.spacing.sm,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    textAlign: 'center',
    color: colors.text,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: DESIGN_TOKENS.radii.md,
  },
})
