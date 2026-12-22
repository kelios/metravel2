import React from 'react';
import { Modal, Pressable, Text, View } from 'react-native';
import Feather from '@expo/vector-icons/Feather';

import Button from '@/components/ui/Button';
import ButtonGroup from '@/components/ui/ButtonGroup';
import { translate as i18nT } from '@/i18n'


type Props = {
  styles: Record<string, any>;
  visible: boolean;
  exportError: string | null;
  isExporting: boolean;
  onClose: () => void;
  onImport: () => void;
  onExport: () => void;
  onOpenManualAdd: () => void;
  onStartSelection: () => void;
  onDeleteAll: () => void;
};

export const PointsListActionsModal: React.FC<Props> = ({
  styles,
  visible,
  exportError,
  isExporting,
  onClose,
  onImport,
  onExport,
  onOpenManualAdd,
  onStartSelection,
  onDeleteAll,
}) => {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.actionsOverlay}>
        <Pressable
          style={styles.actionsBackdrop}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel={i18nT('map:components.UserPoints.PointsListActionsModal.zakryt_menyu_31a2a732')}
        />

        <View style={styles.actionsModal}>
          <View style={styles.actionsHeader}>
            <Text style={styles.actionsTitle}>{i18nT('map:components.UserPoints.PointsListActionsModal.upravlenie_tochkami_a5f80595')}</Text>
            <Pressable
              onPress={onClose}
              accessibilityRole="button"
              accessibilityLabel={i18nT('map:components.UserPoints.PointsListActionsModal.zakryt_menyu_deystviy_93b02919')}
              style={styles.actionsCloseButton}
            >
              <Feather name="x" size={20} color={styles.actionsTitle.color} />
            </Pressable>
          </View>

          {exportError ? <Text style={styles.manualErrorText}>{exportError}</Text> : null}

          {/*
            Не `ActionListSheet`: лист закрывается по нажатию на пункт, а экспорт
            показывает ход и ошибку в этом же открытом меню.
          */}
          {/*
            Пары подобраны по длине подписей: «Импортировать точки» рядом с «Экспортировать KML»
            не помещались в ряд телефона 320–360 ни в одной кириллической локали. Главное
            действие листа одно — импорт; остальные спокойные.
          */}
          <ButtonGroup>
            <Button
              label={i18nT('map:components.UserPoints.PointsListActionsModal.dobavit_vruchnuyu_05015f8e')}
              onPress={onOpenManualAdd}
              accessibilityLabel={i18nT('map:components.UserPoints.PointsListActionsModal.dobavit_vruchnuyu_05015f8e')}
              variant="secondary"
            />
            <Button
              label={i18nT('map:components.UserPoints.PointsListActionsModal.importirovat_tochki_2bbbff1c')}
              onPress={onImport}
              accessibilityLabel={i18nT('map:components.UserPoints.PointsListActionsModal.importirovat_tochki_2bbbff1c')}
            />
          </ButtonGroup>
          <ButtonGroup style={styles.modalSpacing}>
            <Button
              label={i18nT('map:components.UserPoints.PointsListActionsModal.vybrat_tochki_11cd887a')}
              onPress={onStartSelection}
              accessibilityLabel={i18nT('map:components.UserPoints.PointsListActionsModal.vybrat_tochki_11cd887a')}
              variant="secondary"
            />
            <Button
              label={i18nT('map:components.UserPoints.PointsListActionsModal.eksportirovat_kml_98dccbc3')}
              onPress={onExport}
              accessibilityLabel={isExporting ? i18nT('map:components.UserPoints.PointsListActionsModal.eksport_18ea80fc') : i18nT('map:components.UserPoints.PointsListActionsModal.eksportirovat_kml_98dccbc3')}
              loading={isExporting}
              variant="secondary"
            />
          </ButtonGroup>
          <ButtonGroup style={styles.modalSpacing}>
            <Button
              label={i18nT('common:action.cancel')}
              onPress={onClose}
              accessibilityLabel={i18nT('common:action.cancel')}
              variant="ghost"
            />
            <Button
              label={i18nT('map:components.UserPoints.PointsListActionsModal.udalit_vse_tochki_f78e6889')}
              onPress={onDeleteAll}
              accessibilityLabel={i18nT('map:components.UserPoints.PointsListActionsModal.udalit_vse_tochki_f78e6889')}
              variant="danger-outline"
            />
          </ButtonGroup>
        </View>
      </View>
    </Modal>
  );
};
