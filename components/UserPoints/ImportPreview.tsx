import React from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from '@/i18n/LocaleProvider';
import { formatInteger } from '@/i18n/format';
import { useThemedColors } from '@/hooks/useTheme';
import { DESIGN_TOKENS } from '@/constants/designSystem';
import { SelectionGroup } from '@/components/ui/SelectionGroup';
import ColorChip from '@/components/ui/ColorChip';
import type { ScopedImportPreviewResult } from '@/api/pointImportCodec';
import { PointStatus, type DedupePolicy } from '@/types/userPoints';
import { ImportLocationMap } from './ImportLocationMap';

const palette = ['brown', 'green', 'blue', 'red', 'purple', 'yellow', 'pink', 'gray'] as const;
type DefaultColor = typeof palette[number];
export type PreviewOptions = {
  dedupePolicy?: DedupePolicy;
  defaultColor?: DefaultColor;
  defaultStatus?: PointStatus;
};

// A new match may appear after the preview. Never merge without an explicit
// selection, and override the server's legacy "planned" default in both phases.
export const importRequestOptions = (options: PreviewOptions) => ({
  ...options,
  dedupePolicy: options.dedupePolicy ?? 'skip',
  defaultStatus: options.defaultStatus ?? PointStatus.PLANNING,
});

type Props = {
  preview?: ScopedImportPreviewResult;
  options: PreviewOptions;
  onChange: (options: PreviewOptions) => void;
  choosePolicy: boolean;
  loading: boolean;
};

export function ImportPreview({ preview, options, onChange, choosePolicy, loading }: Props) {
  const { t } = useTranslation();
  const colors = useThemedColors();
  const { valid, duplicates } = preview?.summary ?? {};
  const active = {
    dedupePolicy: options.dedupePolicy,
    defaultStatus: importRequestOptions(options).defaultStatus,
    defaultColor: options.defaultColor ?? 'brown',
  } satisfies PreviewOptions;
  const choose = <K extends keyof PreviewOptions>(key: K, value: PreviewOptions[K]) => {
    if ((preview || loading) && active[key] === value) return;
    onChange({ ...options, [key]: value });
  };
  const text = { color: colors.text };
  const labels = {
    [PointStatus.PLANNING]: t('map:components.UserPoints.ImportWizard.planiruyu_80ecf688'),
    visited: t('map:components.UserPoints.ImportWizard.posescheno_95b24d76'),
    want_to_visit: t('map:components.UserPoints.ImportWizard.hochu_posetit_8b29ed38'),
    archived: t('map:components.UserPoints.ImportWizard.arhiv_e18e1d5c'),
  } satisfies Record<PointStatus, string>;
  const colorNames = {
    brown: t('map:components.UserPoints.ImportWizard.brown'),
    green: t('map:components.UserPoints.ImportWizard.green'),
    blue: t('map:components.UserPoints.ImportWizard.blue'),
    red: t('map:components.UserPoints.ImportWizard.red'),
    purple: t('map:components.UserPoints.ImportWizard.purple'),
    yellow: t('map:components.UserPoints.ImportWizard.yellow'),
    pink: t('map:components.UserPoints.ImportWizard.pink'),
    gray: t('map:components.UserPoints.ImportWizard.gray'),
  };
  const policies = [
    { value: 'skip', label: t('map:components.UserPoints.ImportWizard.skip') },
    { value: 'merge', label: t('map:components.UserPoints.ImportWizard.merge') },
    { value: 'duplicate', label: t('map:components.UserPoints.ImportWizard.duplicate') },
  ] satisfies { value: DedupePolicy; label: string }[];

  const settings = (
    <View style={styles.section}>
      {choosePolicy && (
        <SelectionGroup<DedupePolicy | ''> options={policies} value={options.dedupePolicy ?? ''}
          webLabelledBy="import-duplicates" itemStyle={styles.option}
          onChange={dedupePolicy => { if (dedupePolicy) choose('dedupePolicy', dedupePolicy); }} />
      )}
      {loading && <ActivityIndicator />}
      <Text style={text} nativeID="import-status">{t('map:components.UserPoints.ImportWizard.defaults')}</Text>
      <SelectionGroup<PointStatus>
        options={(Object.keys(labels) as PointStatus[]).map(value => ({ value, label: labels[value] }))}
        value={active.defaultStatus} webLabelledBy="import-status" itemStyle={styles.option}
        onChange={defaultStatus => choose('defaultStatus', defaultStatus)} />
      <Text style={text}>{t('map:components.UserPoints.pointsFiltersMeta.tsvet_value1_15250034', {
        value1: colorNames[active.defaultColor],
      })}</Text>
      <View style={styles.palette}>
        {palette.map(color => (
          <ColorChip key={color} color={color} selected={color === active.defaultColor}
            chipSize={48} dotSize={24} onPress={() => choose('defaultColor', color)}
            accessibilityLabel={t('map:components.UserPoints.PointsListManualModal.tsvet_value1_5d6679c3', { value1: colorNames[color] })} />
        ))}
      </View>
    </View>
  );
  return (
    <View style={styles.section}>
      {choosePolicy && (
        <Text nativeID="import-duplicates" style={text}>
          {valid != null && duplicates != null
            ? t('map:components.UserPoints.ImportWizard.matches', {
                value1: formatInteger(valid - duplicates), value2: formatInteger(duplicates),
              })
            : null}
        </Text>
      )}
      <ImportLocationMap points={preview?.points} colorNames={colorNames} statuses={{ ...labels, planned: labels.planning }}>
        {settings}
      </ImportLocationMap>
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: DESIGN_TOKENS.spacing.sm, marginBottom: DESIGN_TOKENS.spacing.md },
  palette: { flexDirection: 'row', flexWrap: 'wrap' },
  option: { minHeight: 48, maxWidth: '100%' },
});
