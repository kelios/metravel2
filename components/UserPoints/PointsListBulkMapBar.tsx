import React, { useState } from 'react';
import { Text, View } from 'react-native';
import Feather from '@expo/vector-icons/Feather';
import ActionListSheet, { type ActionListSheetItem } from '@/components/ui/ActionListSheet';
import Button from '@/components/ui/Button';
import ButtonGroup from '@/components/ui/ButtonGroup';
import { DESIGN_TOKENS } from '@/constants/designSystem';
import { useThemedColors } from '@/hooks/useTheme';
import { PointsListStyles } from './types';
import { translate as i18nT } from '@/i18n'


type BulkProgress = {
  current: number;
  total: number;
} | null;

type PointsListBulkMapBarProps = {
  styles: PointsListStyles;
  isWideScreenWeb: boolean;
  bulkProgress: BulkProgress;
  selectedCount: number;
  isBulkWorking: boolean;
  onBackToList: () => void;
  onClearSelection: () => void;
  onOpenBulkEdit: () => void;
  onOpenDeleteSelected: () => void;
  onDone: () => void;
};

export const PointsListBulkMapBar: React.FC<PointsListBulkMapBarProps> = ({
  styles,
  isWideScreenWeb,
  bulkProgress,
  selectedCount,
  isBulkWorking,
  onBackToList,
  onClearSelection,
  onOpenBulkEdit,
  onOpenDeleteSelected,
  onDone,
}) => {
  const colors = useThemedColors();
  const [menuOpen, setMenuOpen] = useState(false);
  const moreLabel = i18nT('common:screenHeader.more');
  const hasSelection = selectedCount > 0;
  // Внутренняя ширина панели на 320 ≈ 240 px, и в ней ещё счётчик.
  // Три подписи плюс «⋯» (~300 px) переносят кнопку; две и «⋯» остаются в ряду.
  const menuActions: ActionListSheetItem[] = hasSelection ? [
    {
      key: 'list',
      label: i18nT('map:components.UserPoints.PointsListBulkMapBar.spisok_41c8b9c5'),
      icon: 'list',
      accessibilityLabel: i18nT('map:components.UserPoints.PointsListBulkMapBar.nazad_k_spisku_a72b9334'),
      onPress: onBackToList,
      testID: 'bulk-map-menu-list',
    },
    {
      key: 'clear',
      label: i18nT('map:components.UserPoints.PointsListBulkMapBar.snyat_575b693f'),
      icon: 'x',
      accessibilityLabel: i18nT('map:components.UserPoints.PointsListBulkMapBar.snyat_575b693f'),
      onPress: onClearSelection,
      testID: 'bulk-map-menu-clear',
    },
    {
      key: 'delete',
      label: i18nT('common:action.delete'),
      icon: 'trash-2',
      destructive: true,
      accessibilityLabel: i18nT('map:components.UserPoints.PointsListBulkMapBar.udalit_vybrannye_c4749ebe'),
      onPress: () => { if (!isBulkWorking) onOpenDeleteSelected(); },
      testID: 'bulk-map-menu-delete',
    },
  ] : [];

  return (
    <View
      style={[
        styles.bulkMapBar,
        isWideScreenWeb ? { right: 420 + DESIGN_TOKENS.spacing.lg } : null,
      ]}
    >
      <View style={styles.bulkMapBarRow}>
        <Text style={styles.bulkMapBarText}>
          {bulkProgress
            ? i18nT('map:components.UserPoints.PointsListBulkMapBar.udalyaem_value1_value2_aef51245', { value1: bulkProgress.current, value2: bulkProgress.total })
            : hasSelection
              ? i18nT('map:components.UserPoints.PointsListBulkMapBar.vybrano_value1_dc022d4b', { value1: selectedCount })
              : i18nT('map:components.UserPoints.PointsListBulkMapBar.vyberite_tochki_v_spiske_d2006efc')}
        </Text>
        {/*
          Выбор точек, 320 / 360 / 390 — один ряд.
          | действие | ранг | вариант | 320 | 360 | 390 |
          | Изменить (есть выбор) | вторичное | secondary | ряд | ряд | ряд |
          | Список (выбора нет) | вторичное | secondary | ряд | ряд | ряд |
          | Готово | основное | primary | ряд, справа | ряд | ряд |
          | Список, Снять, Удалить при выборе | редкое / опасное | лист, удаление destructive | ⋯ | ⋯ | ⋯ |
          `fill={false}`: ряд стоит рядом со счётчиком и меряется по подписям.
        */}
        <ButtonGroup fill={false} align="end" testID="bulk-map-actions">
          {hasSelection ? (
            <Button
              testID="bulk-map-edit"
              label={i18nT('map:components.UserPoints.PointsListBulkMapBar.izmenit_d066c372')}
              onPress={onOpenBulkEdit}
              disabled={isBulkWorking}
              variant="secondary"
              accessibilityLabel={i18nT('map:components.UserPoints.PointsListBulkMapBar.izmenit_d066c372')}
            />
          ) : (
            <Button
              testID="bulk-map-list"
              label={i18nT('map:components.UserPoints.PointsListBulkMapBar.spisok_41c8b9c5')}
              onPress={onBackToList}
              disabled={isBulkWorking}
              variant="secondary"
              accessibilityLabel={i18nT('map:components.UserPoints.PointsListBulkMapBar.nazad_k_spisku_a72b9334')}
            />
          )}
          <Button
            testID="bulk-map-done"
            label={i18nT('map:components.UserPoints.PointsListBulkMapBar.gotovo_e773b749')}
            onPress={onDone}
            disabled={isBulkWorking}
            variant="primary"
            accessibilityLabel={i18nT('map:components.UserPoints.PointsListBulkMapBar.gotovo_e773b749')}
          />
          {hasSelection ? (
            <Button
              testID="bulk-map-more"
              iconOnly
              variant="ghost"
              label={moreLabel}
              accessibilityLabel={moreLabel}
              disabled={isBulkWorking}
              icon={<Feather name="more-horizontal" size={18} color={colors.text} />}
              onPress={() => setMenuOpen(true)}
            />
          ) : null}
        </ButtonGroup>
      </View>
      <ActionListSheet
        visible={menuOpen && hasSelection}
        onClose={() => setMenuOpen(false)}
        title={moreLabel}
        actions={menuActions}
      />
    </View>
  );
};
