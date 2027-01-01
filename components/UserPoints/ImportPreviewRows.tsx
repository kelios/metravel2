import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Feather from '@expo/vector-icons/Feather';
import { useTranslation } from '@/i18n/LocaleProvider';
import { formatInteger } from '@/i18n/format';
import { useThemedColors } from '@/hooks/useTheme';
import IconButton from '@/components/ui/IconButton';
import { SelectionGroup } from '@/components/ui/SelectionGroup';
import type { ImportIssue } from '@/api/pointImportCodec';
import { issueLine } from './pointImportReport';

type PagerProps = { start: number; total: number; pageSize: number; select: (position: number) => void };

export function PreviewPager({ start, total, pageSize, select }: PagerProps) {
  const { t } = useTranslation();
  const colors = useThemedColors();
  const text = { color: colors.text };
  if (total <= pageSize) return null;
  return (
    <View style={styles.pages}>
      <IconButton label={t('shared:components.ui.PaginationComponent.predyduschaya_stranitsa_b461eb43')}
        icon={<Feather name="chevron-left" size={20} color={colors.text} />} disabled={!start}
        onPress={() => select(start - pageSize)} />
      <Text style={[styles.range, text]}>{formatInteger(start + 1)}–{formatInteger(Math.min(start + pageSize, total))} / {formatInteger(total)}</Text>
      <IconButton label={t('shared:components.ui.PaginationComponent.sleduyuschaya_stranitsa_b4472dd4')}
        icon={<Feather name="chevron-right" size={20} color={colors.text} />} disabled={start + pageSize >= total}
        onPress={() => select(start + pageSize)} />
    </View>
  );
}

const PAGE = 10;

export function ImportIssues({ errors }: { errors: ImportIssue[] }) {
  const { t } = useTranslation();
  const colors = useThemedColors();
  const [selected, select] = useState(0);
  const start = Math.floor(selected / PAGE) * PAGE;
  const options = errors.slice(start, start + PAGE).map(({ index }, offset) => {
    const value = start + offset;
    const label = index !== null && index < Number.MAX_SAFE_INTEGER
      ? t('map:components.UserPoints.ImportWizard.reportPoint', { value1: formatInteger(index + 1) })
      : t('map:components.UserPoints.ImportWizard.issueNumber', { value1: formatInteger(value + 1) });
    return { value, label };
  });
  return (
    <View>
      <Text nativeID="import-issues" style={{ color: colors.danger }}>
        {t('map:components.UserPoints.ImportWizard.oshibki_a939e151', { value1: formatInteger(errors.length) })}
      </Text>
      <PreviewPager start={start} total={errors.length} pageSize={PAGE} select={select} />
      <SelectionGroup<number> options={options} value={selected} onChange={select}
        webLabelledBy="import-issues" itemStyle={styles.option} />
      <Text selectable style={{ color: colors.danger }}>{issueLine(errors[selected])}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  pages: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  range: { flexShrink: 1, textAlign: 'center' },
  option: { minHeight: 48, minWidth: 48, maxWidth: '100%' },
});
