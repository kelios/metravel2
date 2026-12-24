import { Text, View, useWindowDimensions } from 'react-native'
import Button from '@/components/ui/Button'
import ButtonGroup from '@/components/ui/ButtonGroup'
import { BUTTON_MIN_TARGET } from '@/components/ui/buttonGroupLayout'
import { useTranslation } from '@/i18n/LocaleProvider'
import { useThemedColors } from '@/hooks/useTheme'
import { formatInteger } from '@/i18n/format'
import type { useCatalogComparison } from './useCatalogComparison'
import type { FilterOptions } from '../utils/listTravelTypes'

type Props = { comparison: ReturnType<typeof useCatalogComparison>; transports?: FilterOptions['transports'] }
const PANEL_MARGIN_VERTICAL = 6

/** Место кнопки над карточками, пока первая загрузка не показала, есть ли что сравнивать (#4304). */
export const catalogComparisonPlaceholder = (
  <View style={{ height: BUTTON_MIN_TARGET + PANEL_MARGIN_VERTICAL * 2 }} testID="catalog-comparison-placeholder" />
)

export default function CatalogComparisonPanel({ comparison, transports }: Props) {
  const { t } = useTranslation()
  const colors = useThemedColors()
  const { width } = useWindowDimensions()
  const unknown = t('homeStatic:catalogPlanning.unknown')
  const transportName = (id: number) => transports?.find(option => String(option.id) === String(id))?.name ?? unknown
  return <View style={{ gap: 6, marginVertical: PANEL_MARGIN_VERTICAL }}>
    {!comparison.mode ? <Button size="sm" variant="secondary" label={t('homeStatic:catalogPlanning.compareMode')} onPress={comparison.start} /> : <>
      <Text accessibilityLiveRegion="polite" style={{ color: colors.text }}>{t('homeStatic:catalogPlanning.compareSelect', { count: formatInteger(comparison.ids.length) })}</Text>
      <ButtonGroup style={{ gap: 6 }}>
        <Button size="sm" variant="ghost" label={t('homeStatic:catalogPlanning.cancel')} onPress={comparison.clear} />
        <Button size="sm" label={t('homeStatic:catalogPlanning.compare')} disabled={comparison.ids.length < 2 || comparison.loading}
          loading={comparison.loading} onPress={() => { void comparison.compare(); }} />
      </ButtonGroup>
      {comparison.failed && <Text accessibilityRole="alert" style={{ color: colors.danger }}>{t('homeStatic:catalogPlanning.compareError')}</Text>}
      {comparison.rows && <View style={{ gap: 6 }}>
        <Text style={{ color: colors.textMuted }}>{t('homeStatic:catalogPlanning.compareNote')}</Text>
        <View style={{ flexDirection: width >= 1000 ? 'row' : 'column', flexWrap: 'wrap', gap: 6 }}>
        {comparison.rows.map(row => <View key={row.id} testID={`compare-route-${row.id}`} style={{ flex: width >= 1000 ? 1 : undefined, minWidth: width >= 1000 ? 150 : undefined, borderColor: colors.border, borderWidth: 1, borderRadius: 8, padding: 10, gap: 4 }}>
          <Text accessibilityRole="header" style={{ color: colors.text, fontWeight: '700' }}>{row.title}</Text>
          <Text style={{ color: colors.text }}>{t('homeStatic:catalogPlanning.days')}: {row.days === null ? unknown : formatInteger(row.days)}</Text>
          <Text style={{ color: colors.text }}>{t('homeStatic:catalogPlanning.geography')}: {row.geography ?? unknown}</Text>
          <Text style={{ color: colors.text }}>{t('homeStatic:catalogPlanning.transport')}: {row.transports?.map(transportName).join(', ') || unknown}</Text>
        </View>)}
        </View>
      </View>}
    </>}
  </View>
}
