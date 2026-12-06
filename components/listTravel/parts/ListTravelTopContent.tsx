import { Text, View } from 'react-native'
import Button from '@/components/ui/Button'
import { Heading } from '@/components/ui/Typography'
import { formatInteger, formatList, translate as i18nT } from '@/i18n'
import { useTranslation } from '@/i18n/LocaleProvider'
import type { createListTravelBaseStyles } from '../ListTravelBase.styles'


type ListTravelBaseStyles = ReturnType<typeof createListTravelBaseStyles>

type TopContentStyles = Pick<
  ListTravelBaseStyles,
  | 'fallbackNotice'
  | 'fallbackNoticeTitle'
  | 'fallbackNoticeText'
  | 'fallbackNoticeAction'
>

type RelaxationNoticeProps = {
  stage: 'light' | 'medium' | 'broad'
  strictCount: number
  alternativesCount: number
  removedFilterLabels: string[]
  removedMonthLabel?: string
  onRemoveMonth?: () => void
  onClearAll: () => void
  styles: TopContentStyles
}

// The web compiler can inline only literal translation keys.
function getRelaxedStageLabel(stage: RelaxationNoticeProps['stage']) {
  switch (stage) {
    case 'light':
      return i18nT('travel:components.listTravel.listTravelBaseModel.fallback.light')
    case 'medium':
      return i18nT('travel:components.listTravel.listTravelBaseModel.fallback.medium')
    case 'broad':
      return i18nT('travel:components.listTravel.listTravelBaseModel.fallback.broad')
  }
}

export default function ListTravelRelaxationNotice({
  stage,
  strictCount,
  alternativesCount,
  removedFilterLabels,
  removedMonthLabel,
  onRemoveMonth,
  onClearAll,
  styles,
}: RelaxationNoticeProps) {
  const { t } = useTranslation()
  const total = formatInteger(alternativesCount)

  return (
    <View style={styles.fallbackNotice} testID="travel-results-fallback-notice">
      <Text style={styles.fallbackNoticeText}>
        {strictCount === 0
          ? t('travel:components.listTravel.parts.ListTravelTopContent.noExactMatches')
          : t('travel:components.listTravel.parts.ListTravelTopContent.exactMatchesCount', { total: formatInteger(strictCount) })}
      </Text>
      <Heading level={2} style={styles.fallbackNoticeTitle}>
        {removedMonthLabel
          ? t('travel:components.listTravel.parts.ListTravelTopContent.alternativesWithoutMonth', { month: removedMonthLabel, total })
          : t('travel:components.listTravel.parts.ListTravelTopContent.alternativesCount', { total })}
      </Heading>
      {!removedMonthLabel && (
        <Text style={styles.fallbackNoticeText}>
          {getRelaxedStageLabel(stage)}
          {removedFilterLabels.length > 0 ? ` — ${formatList(removedFilterLabels)}` : ''}
        </Text>
      )}
      <Button
        label={onRemoveMonth
          ? t('travel:components.listTravel.parts.ListTravelTopContent.removeMonthFilter')
          : t('travel:components.listTravel.parts.ListTravelTopContent.sbrosit_usloviya_8558df42')}
        accessibilityLabel={onRemoveMonth
          ? undefined
          : t('travel:components.listTravel.parts.ListTravelTopContent.sbrosit_usloviya_i_pokazat_vse_marshruty_db3cc1e4')}
        onPress={onRemoveMonth ?? onClearAll}
        variant="soft"
        size="sm"
        style={styles.fallbackNoticeAction}
      />
    </View>
  )
}
