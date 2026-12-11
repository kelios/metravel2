import React, { Suspense, useCallback } from 'react'
import { ActivityIndicator, Platform, View, Text } from 'react-native'

import type { Travel } from '@/types/types'

import type { AnchorsMap } from '../TravelDetailsTypes'
import { translate as i18nT } from '@/i18n'
import { useTranslation } from '@/i18n/LocaleProvider'
import { canRenderBelkrajWidget } from '@/components/belkraj/belkrajAvailability'
import { getAccessibilityRole } from '@/utils/a11y'


const EXCURSION_CONTAINER_STYLE = { marginTop: 12 } as const
const EXCURSION_FALLBACK_STYLE = { minHeight: 160, paddingVertical: 16, alignItems: 'center' as const }
const EXCURSION_STATUS_STYLE = { height: '100%', justifyContent: 'center', paddingHorizontal: 16, paddingVertical: 12 } as const
const EXCURSION_PREVIEW_STYLE = { height: 'clamp(208px, 30vw, 324px)' } as const

const LazyBelkrajWidget = React.lazy(() => import('@/components/belkraj/BelkrajWidget'))

const Fallback = () => (
  <View style={EXCURSION_FALLBACK_STYLE}>
    <ActivityIndicator size="small" accessibilityLabel={i18nT('travel:components.travel.details.sections.ExcursionsSection.zagruzka_ekskursiy_49fb29be')} />
  </View>
)

// Web-a11y роли на RN-примитивах через канонический хелпер utils/a11y
// (getAccessibilityRole: web-роли 'region'/'heading' → типобезопасный
// AccessibilityRole, any локализован в хелпере). dataSet — RN-way: RN-web
// рендерит его тем же DOM-атрибутом data-section-key (селектор e2e сохранён).
const webRegionProps = Platform.OS === 'web'
  ? {
      accessibilityRole: getAccessibilityRole('region'),
      dataSet: { sectionKey: 'excursions' },
    }
  : null

const webHeadingProps = Platform.OS === 'web'
  ? {
      accessibilityRole: getAccessibilityRole('heading'),
      'aria-level': 2,
    }
  : null

export const ExcursionsSection: React.FC<{
  travel: Travel
  anchors: AnchorsMap
  styles: any
  shouldForceRenderExcursions: boolean
}> = ({ travel, anchors, styles }) => {
  const { t } = useTranslation()
  const renderStatus = useCallback((status: 'pending' | 'unavailable') => (
    <View role="status" style={EXCURSION_STATUS_STYLE}>
      <Text style={styles.sectionSubtitle}>
        {status === 'pending'
          ? t('travel:components.travel.details.sections.ExcursionsSection.zagruzka_ekskursiy_49fb29be')
          : t('travel:components.travel.details.sections.ExcursionsSection.offersUnavailable')}
      </Text>
    </View>
  ), [styles.sectionSubtitle, t])

  // Обвязку секции (заголовок + подзаголовок + карточка) рисуем только когда виджет
  // реально что-то отдаст — иначе остаётся пустая карточка-призрак (#1452). Тот же
  // предикат гейтит ссылку «Экскурсии» в buildTravelSectionLinks, чтобы в навигации
  // не появился пункт, ведущий в никуда.
  if (!canRenderBelkrajWidget(travel.travelAddress, travel.countryCode)) return null

  const widget = (
    <LazyBelkrajWidget
      countryCode={travel.countryCode}
      points={travel.travelAddress as any}
      cardsCount={6}
      renderStatus={Platform.OS === 'web' ? renderStatus : undefined}
    />
  )

  const section = (
    <View
      ref={anchors.excursions}
      style={[styles.sectionContainer, styles.contentStable, styles.webOptionalDeferredSection]}
      collapsable={false}
      accessibilityLabel={i18nT('travel:components.travel.details.sections.ExcursionsSection.ekskursii_ff03bd20')}
      {...(webRegionProps ?? {})}
    >
      <Text
        style={styles.sectionHeaderText}
        {...(webHeadingProps ?? {})}
      >{i18nT('travel:components.travel.details.sections.ExcursionsSection.ekskursii_ff03bd20')}</Text>
      <Text style={styles.sectionSubtitle}>{i18nT('travel:components.travel.details.sections.ExcursionsSection.pokazhem_ekskursii_ryadom_s_tochkami_marshru_e864b7dc')}</Text>

      <View style={[EXCURSION_CONTAINER_STYLE, styles.excursionsWidgetCard]}>
        {Platform.OS === 'web' ? (
          <div data-testid="travel-excursions-preview" style={EXCURSION_PREVIEW_STYLE}>
            <Suspense fallback={renderStatus('pending')}>{widget}</Suspense>
          </div>
        ) : widget}
      </View>
    </View>
  )

  return Platform.OS === 'web' ? section : <Suspense fallback={<Fallback />}>{section}</Suspense>
}

export default React.memo(ExcursionsSection)
