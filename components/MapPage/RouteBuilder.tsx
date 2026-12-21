import React, { useMemo } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import AddressSearch, { ADDRESS_SEARCH_FIELD_HEIGHT, type AddressDraft } from '@/components/MapPage/AddressSearch';
import { useThemedColors, type ThemedColors } from '@/hooks/useTheme';
import type { MapRouteAddressSelect } from '@/context/MapFiltersContext';
import type { LatLng } from '@/types/coordinates';
import MapIcon from './MapIcon';
import IconButton, { ICON_BUTTON_TOUCH_TARGET_BY_SIZE } from '@/components/ui/IconButton';
import { translate as i18nT } from '@/i18n'
export type RouteAddressDrafts = {
  start: AddressDraft;
  end: AddressDraft;
  active: boolean;
  cancel: () => void;
};

interface RouteBuilderProps {
  startSelected: boolean;
  startAddress: string;
  endAddress: string;
  onAddressSelect: MapRouteAddressSelect;
  onAddressClear?: (isStart: boolean) => void;
  onSwap?: () => void;
  onClear?: () => void;
  compact?: boolean;
  addressDrafts?: RouteAddressDrafts;
  inlineAddressResults?: boolean;
  /** #4449: центр смещения явного поиска — уже выбранная точка маршрута. */
  searchFocus?: LatLng | null;
}

const RouteBuilder: React.FC<RouteBuilderProps> = ({
  startSelected,
  startAddress,
  endAddress,
  onAddressSelect,
  onAddressClear,
  onSwap,
  onClear,
  compact = false,
  addressDrafts,
  inlineAddressResults = false,
  searchFocus = null,
}) => {
  const colors = useThemedColors();
  const styles = useMemo(() => getStyles(colors, compact), [colors, compact]);

  // Видимый круг обеих кнопок ряда — один размер; тач-таргет даёт IconButton (#1739).
  const actionVisualSize = ACTION_VISUAL_SIZE(compact);

  const hasRoute = Boolean(startAddress && endAddress);
  const hasAnyAddress = Boolean(startAddress || endAddress);

  return (
    <View style={styles.routeBuilder} testID="route-builder">
      {hasAnyAddress && (
        <View style={styles.actionsRow}>
          {onSwap && hasRoute && (
            <IconButton
              testID="route-swap"
              icon={<MapIcon name="swap-vert" size={compact ? 16 : 18} color={colors.primaryDark} />}
              label={i18nT('map:components.MapPage.RouteBuilder.pomenyat_start_i_finish_mestami_1bd61586')}
              size={compact ? 'sm' : 'md'}
              visualSize={actionVisualSize}
              onPress={onSwap}
              visualStyle={styles.swapActionSurface}
            />
          )}
          {onClear && (
            <IconButton
              testID="route-clear"
              icon={<MapIcon name="close" size={compact ? 16 : 18} color={colors.textMuted} />}
              label={i18nT('map:components.MapPage.RouteBuilder.ochistit_marshrut_c7535487')}
              size={compact ? 'sm' : 'md'}
              visualSize={actionVisualSize}
              onPress={onClear}
              visualStyle={styles.clearActionSurface}
            />
          )}
        </View>
      )}

      <View style={styles.addressContainer}>
        <View style={[styles.addressRow, inlineAddressResults && styles.inlineAddressRow]}>
          <View style={[styles.addressIcon, styles.startIcon, inlineAddressResults && styles.inlineAddressIcon]}>
            <MapIcon name="trip-origin" size={compact ? 14 : 16} color={colors.textOnDark} />
          </View>
          <View style={styles.addressInputWrapper}>
            <AddressSearch
              testID="route-start-address"
              draft={addressDrafts?.start}
              placeholder={i18nT('map:components.MapPage.RouteBuilder.start_73c944ad')}
              value={startAddress}
              onAddressSelect={(addr, coords) => onAddressSelect(addr, coords, true)}
              enableCoordinateInput
              onClear={() => onAddressClear?.(true)}
              dense={compact}
              inlineResults={inlineAddressResults}
              focus={searchFocus}
            />
          </View>
        </View>

        {startSelected && (
          <>
            <View style={styles.connectorContainer}>
              <View style={styles.connectorLine} />
            </View>
            <View style={[styles.addressRow, inlineAddressResults && styles.inlineAddressRow]}>
              <View style={[styles.addressIcon, styles.endIcon, inlineAddressResults && styles.inlineAddressIcon]}>
                <MapIcon name="location-on" size={compact ? 14 : 16} color={colors.textOnDark} />
              </View>
              <View style={styles.addressInputWrapper}>
                <AddressSearch
                  testID="route-end-address"
                  draft={addressDrafts?.end}
                  placeholder={i18nT('map:components.MapPage.RouteBuilder.finish_693a48bc')}
                  value={endAddress}
                  onAddressSelect={(addr, coords) => onAddressSelect(addr, coords, false)}
                  enableCoordinateInput
                  onClear={() => onAddressClear?.(false)}
                  dense={compact}
                  inlineResults={inlineAddressResults}
                  focus={searchFocus}
                />
              </View>
            </View>
          </>
        )}
      </View>

      {!startSelected && (
        <Text style={styles.hint} testID="route-hint-start">
          {i18nT('map:components.MapPage.RouteBuilder.kosnites_karty_ili_vvedite_adres_starta_f1abce46')}</Text>
      )}
      {startSelected && !endAddress && (
        <Text style={styles.hint} testID="route-hint-end">
          {i18nT('map:components.MapPage.RouteBuilder.teper_vyberite_tochku_finisha_82361621')}</Text>
      )}
    </View>
  );
};

/**
 * Ряд действий держит вертикальный запас под рамку тач-таргета кнопок: рамка
 * IconButton в режиме `visualSize` вынесена в отрицательные поля, а на native
 * тап доходит до потомка только внутри границ родителя — без паддинга верхняя
 * и нижняя полоски рамки были бы мёртвыми (#1739, тот же эффект у
 * MapMobileTopOverlay). Видимые круги при этом не двигаются.
 */
const ACTION_VISUAL_SIZE = (compact: boolean) => (compact ? 26 : 32);
const actionFrameInset = (compact: boolean) =>
  (ICON_BUTTON_TOUCH_TARGET_BY_SIZE[compact ? 'sm' : 'md'] - ACTION_VISUAL_SIZE(compact)) / 2;

const addressIconSize = (compact: boolean) => (compact ? 22 : 28);

const getStyles = (colors: ThemedColors, compact: boolean) => StyleSheet.create({
  routeBuilder: {
    gap: compact ? 4 : 12,
  },
  // Видимые круги «очистить»/«поменять» прежние (26/32), тач-таргет — рамка
  // 44/48 самого IconButton в режиме `visualSize` (#1739); размер здесь не задаётся.
  clearActionSurface: {
    backgroundColor: colors.backgroundSecondary,
  },
  addressContainer: {
    gap: 0,
  },
  addressRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: compact ? 8 : 12,
  },
  inlineAddressRow: {
    alignItems: 'flex-start',
  },
  inlineAddressIcon: {
    marginTop: (ADDRESS_SEARCH_FIELD_HEIGHT - addressIconSize(compact)) / 2,
  },
  addressIcon: {
    width: addressIconSize(compact),
    height: addressIconSize(compact),
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: compact ? 11 : 14,
    zIndex: 2,
  },
  startIcon: {
    backgroundColor: colors.success,
  },
  endIcon: {
    backgroundColor: colors.danger,
  },
  actionsRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    // Зазор не меньше двух отступов рамки: рамки соседей касаются, но не
    // заезжают на видимый круг друг друга — иначе тап по правому краю
    // «поменять местами» ловила бы поздняя в DOM «очистить маршрут» (#1739).
    gap: Math.max(compact ? 4 : 8, 2 * actionFrameInset(compact)),
    marginBottom: compact ? 2 : 8,
    // Запас только по вертикали: горизонтальная полоска рамки крайней кнопки
    // выходит за ряд и на native мертва (тач не идёт за границы родителя);
    // сдвигать круги внутрь ради неё не стали — по горизонтали выигрыш web-only.
    paddingVertical: actionFrameInset(compact),
  },
  addressInputWrapper: {
    flex: 1,
  },
  connectorContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    height: compact ? 8 : 16,
    marginLeft: compact ? 10 : 13,
    position: 'relative',
  },
  connectorLine: {
    width: 2,
    height: '100%',
    backgroundColor: colors.borderLight,
    borderRadius: 1,
    position: 'absolute',
    left: 0,
    top: 0,
  },
  swapActionSurface: {
    backgroundColor: colors.primarySoft,
  },
  hint: {
    fontSize: compact ? 10 : 11,
    color: colors.textMuted,
    fontStyle: 'normal',
    paddingHorizontal: compact ? 0 : 8,
    paddingTop: compact ? 2 : 0,
  },
});

export default React.memo(RouteBuilder);
