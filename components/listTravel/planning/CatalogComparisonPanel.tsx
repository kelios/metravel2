import type { RefObject } from 'react'
import { Text, View, useWindowDimensions, type ViewInstance } from 'react-native'
import Button from '@/components/ui/Button'
import ButtonGroup from '@/components/ui/ButtonGroup'
import { useTranslation } from '@/i18n/LocaleProvider'
import { useThemedColors } from '@/hooks/useTheme'
import { formatInteger } from '@/i18n/format'
import { recoverWebFocus } from '@/utils/webFocusRecovery'
import type { useCatalogComparison } from './useCatalogComparison'
import type { FilterOptions } from '../utils/listTravelTypes'

type Comparison = ReturnType<typeof useCatalogComparison>
type ToggleRef = RefObject<ViewInstance | null>

/**
 * Вход в сравнение — действие в ряду управления каталогом. Пока первая загрузка
 * не показала, есть ли что сравнивать, кнопка стоит на своём месте выключенной:
 * соседи по ряду и карточки не сдвигаются (#4304).
 */
export function CatalogComparisonToggle({ comparison, pending, toggleRef }: { comparison: Comparison; pending: boolean; toggleRef: ToggleRef }) {
  const { t } = useTranslation()
  return <Button ref={toggleRef} size="sm" variant="outline" testID="catalog-comparison-toggle" label={t('homeStatic:catalogPlanning.compareMode')}
    labelNumberOfLines={1} disabled={pending} expanded={comparison.mode} onPress={comparison.mode ? comparison.clear : comparison.start} />
}

type Props = { comparison: Comparison; transports?: FilterOptions['transports']; toggleRef: ToggleRef }

/** Выбор и таблица сравнения под рядом управления; вне режима места не занимает. */
export default function CatalogComparisonPanel({ comparison, transports, toggleRef }: Props) {
  const { t } = useTranslation()
  const colors = useThemedColors()
  const { width } = useWindowDimensions()
  const unknown = t('homeStatic:catalogPlanning.unknown')
  const transportName = (id: number) => transports?.find(option => String(option.id) === String(id))?.name ?? unknown
  if (!comparison.mode) return null
  const cancel = () => {
    comparison.clear()
    requestAnimationFrame(() => { recoverWebFocus(toggleRef.current) })
  }
  return <View style={{ gap: 6, marginBottom: 12 }} testID="catalog-comparison-panel">
    <Text accessibilityLiveRegion="polite" style={{ color: colors.text }}>{t('homeStatic:catalogPlanning.compareSelect', { count: formatInteger(comparison.ids.length) })}</Text>
    <ButtonGroup style={{ gap: 6 }}>
      <Button size="sm" variant="ghost" label={t('homeStatic:catalogPlanning.cancel')} onPress={cancel} />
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
  </View>
}
