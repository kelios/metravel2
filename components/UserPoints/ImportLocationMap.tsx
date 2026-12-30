import React, { useMemo, useState } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { PreviewPager } from './ImportPreviewRows';
import { useTranslation } from '@/i18n/LocaleProvider';
import { formatInteger, formatNumber } from '@/i18n/format';
import { useThemedColors } from '@/hooks/useTheme';
import { DESIGN_TOKENS } from '@/constants/designSystem';
import RadioPressable from '@/components/ui/RadioPressable';
import { handleWebViewRadioGroupKeyDown } from '@/components/ui/SelectionGroup';
import type { ImportPreviewPoint } from '@/types/userPoints';
import { minimalLongitudeArc, nearestWorldLongitude, wrapLongitude } from '@/utils/circularLongitude';

const PAGE = 5;
const MAX_PINS = 100;
const coordinate = (n: number) => formatNumber(n, { maximumFractionDigits: 6 }) + '°';
const location = (point: ImportPreviewPoint) => [coordinate(point.latitude), coordinate(point.longitude)].join(' · ');

// All rows passed the import codec. Use the complete extent even for sampled files.
export function projectImport(points: ImportPreviewPoint[]) {
  const { west, east } = minimalLongitudeArc(points.map(point => point.longitude));
  let north = -90;
  let south = 90;
  for (const point of points) {
    north = Math.max(north, point.latitude);
    south = Math.min(south, point.latitude);
  }
  const lat = (north + south) / 2;
  const lon = (west + east) / 2;
  const cos = Math.max(0.01, Math.cos(lat * Math.PI / 180));
  const scale = 1 / Math.max((east - west) * cos / 216, (north - south) / 116, 1e-10);
  const project = (point: ImportPreviewPoint) => ({
    cx: 120 + (nearestWorldLongitude(point.longitude, lon) - lon) * cos * scale,
    cy: 70 - (point.latitude - lat) * scale,
  });
  const count = Math.min(MAX_PINS, points.length);
  const sample = Array.from({ length: count }, (_, index) =>
    Math.floor(index * (points.length - 1) / Math.max(1, count - 1)));
  return { north, south, west, east, project, sample };
}

type Props = { children: React.ReactNode; points?: ImportPreviewPoint[]; colorNames: Record<string, string>; statuses: Record<string, string> };

export function ImportLocationMap({ points, colorNames, statuses, children }: Props) {
  const { t } = useTranslation();
  const colors = useThemedColors();
  const [index, select] = useState(0);
  const map = useMemo(() => points?.length ? projectImport(points) : null, [points]);
  // Keep the focused settings in the same slot while replacing the map and rows.
  const layout = (header: React.ReactNode, rows: React.ReactNode) => (
    <View style={styles.section}>{header}{children}{rows}</View>
  );
  if (!map || !points) return layout(null, null);
  const selected = index < points.length ? index : 0;
  const start = Math.floor(selected / PAGE) * PAGE;
  const pins = map.sample.includes(selected) ? map.sample : [...map.sample.slice(1), selected];
  const text = { color: colors.text };
  const extent = t('map:components.UserPoints.ImportWizard.extent', {
    value1: [coordinate(map.south), coordinate(map.north)].join(' … '),
    value2: [coordinate(wrapLongitude(map.west)), coordinate(wrapLongitude(map.east))].join(' … '),
  });
  return layout(
    <>
      <Text nativeID="import-map" style={text}>{t('map:components.UserPoints.ImportWizard.pins', {
        value1: formatInteger(pins.length), value2: formatInteger(points.length),
      })}</Text>
      <View style={{ backgroundColor: colors.backgroundSecondary }}>
        <Svg width="100%" height={140} viewBox="0 0 240 140" accessible={false}>
          <Path d="M0 0H240V140H0Z M60 0V140 M120 0V140 M180 0V140 M0 35H240 M0 70H240 M0 105H240"
            fill="none" stroke={colors.border} />
          {pins.map(index => index !== selected &&
            <Circle key={index} {...map.project(points[index])} r={3} fill={colors.textMuted} />)}
          <Circle {...map.project(points[selected])} r={6} strokeWidth={2} stroke={colors.surface} fill={colors.primary} />
        </Svg>
      </View>
      <Text style={text}>{extent}</Text>
      <Text style={text}>{[points[selected].name, location(points[selected]), points[selected].address].filter(Boolean).join(' · ')}</Text>
    </>,
    <>
      <PreviewPager start={start} total={points.length} pageSize={PAGE} select={select} />
      <View {...(Platform.OS === 'web' ? { role: 'radiogroup' as const, 'aria-labelledby': 'import-map',
        onKeyDown: handleWebViewRadioGroupKeyDown } : {})}>
        {points.slice(start, start + PAGE).map((point, offset) => {
          const index = start + offset;
          const checked = index === selected;
          const status = Object.prototype.hasOwnProperty.call(statuses, point.status) ? statuses[point.status] : point.status;
          const color = Object.prototype.hasOwnProperty.call(colorNames, point.color) ? colorNames[point.color] : point.color;
          const details = [point.categoryIds.join(', '), status, color].filter(Boolean).join(' · ');
          return (
            <RadioPressable key={index} onSelect={() => select(index)} accessibilityState={{ checked }}
              accessibilityLabel={[point.name, location(point), details].join(' · ')}
              {...(Platform.OS === 'web' ? { tabIndex: checked ? 0 : -1 } : {})}
              style={[styles.row, { borderColor: checked ? colors.primary : colors.border }]}>
              <Text style={text}>{point.name}</Text>
              <Text style={text}>{location(point)}</Text>
              <Text style={{ color: colors.textMuted }}>{details}</Text>
            </RadioPressable>
          );
        })}
      </View>
    </>,
  );
}

const styles = StyleSheet.create({
  section: { gap: DESIGN_TOKENS.spacing.xs },
  row: {
    minHeight: 48, padding: DESIGN_TOKENS.spacing.sm, marginBottom: DESIGN_TOKENS.spacing.xs,
    borderRadius: DESIGN_TOKENS.radii.sm, borderWidth: 1,
  },
});
