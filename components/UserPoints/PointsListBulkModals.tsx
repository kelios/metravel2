import React from 'react';
import { Modal, Pressable, Text, View } from 'react-native';
import FormFieldWithValidation from '@/components/forms/FormFieldWithValidation';
import SimpleMultiSelect from '@/components/forms/SimpleMultiSelect';
import Button from '@/components/ui/Button';
import ButtonGroup from '@/components/ui/ButtonGroup';
import { PointStatus, STATUS_LABELS } from '@/types/userPoints';
import { PointsListStyles } from './types';
import { translate as i18nT } from '@/i18n'


type PointsListBulkModalsProps = {
  styles: PointsListStyles;
  pointToDelete: { name?: string } | null;
  onClosePointDelete: () => void;
  onConfirmPointDelete: () => void;
  showBulkEdit: boolean;
  onCloseBulkEdit: () => void;
  bulkStatus: PointStatus | null;
  onBulkStatusChange: (status: PointStatus | null) => void;
  onApplyBulkEdit: () => void;
  showConfirmDeleteSelected: boolean;
  onCloseConfirmDeleteSelected: () => void;
  selectedCount: number;
  onDeleteSelected: () => void;
  showConfirmDeleteAll: boolean;
  onCloseConfirmDeleteAll: () => void;
  onDeleteAll: () => void;
  isBulkWorking: boolean;
};

export const PointsListBulkModals: React.FC<PointsListBulkModalsProps> = ({
  styles,
  pointToDelete,
  onClosePointDelete,
  onConfirmPointDelete,
  showBulkEdit,
  onCloseBulkEdit,
  bulkStatus,
  onBulkStatusChange,
  onApplyBulkEdit,
  showConfirmDeleteSelected,
  onCloseConfirmDeleteSelected,
  selectedCount,
  onDeleteSelected,
  showConfirmDeleteAll,
  onCloseConfirmDeleteAll,
  onDeleteAll,
  isBulkWorking,
}) => {
  return (
    <>
      <Modal
        visible={Boolean(pointToDelete)}
        transparent
        animationType="fade"
        onRequestClose={onClosePointDelete}
      >
        <View style={styles.actionsOverlay}>
          <Pressable
            style={styles.actionsBackdrop}
            onPress={onClosePointDelete}
            accessibilityRole="button"
            accessibilityLabel={i18nT('common:action.close')}
          />

          <View style={styles.actionsModal}>
            <Text style={styles.actionsTitle}>{i18nT('map:components.UserPoints.PointsListBulkModals.udalit_tochku_c48d576a')}</Text>
            <Text style={styles.modalSubtext}>{String(pointToDelete?.name ?? '')}</Text>

            <ButtonGroup align="end" style={styles.modalSpacing}>
              <Button
                label={i18nT('common:action.cancel')}
                onPress={onClosePointDelete}
                accessibilityLabel={i18nT('common:action.cancel')}
                variant="ghost"
              />
              <Button
                label={i18nT('common:action.delete')}
                onPress={onConfirmPointDelete}
                disabled={isBulkWorking}
                loading={isBulkWorking}
                accessibilityLabel={i18nT('common:action.delete')}
                variant="danger"
              />
            </ButtonGroup>
          </View>
        </View>
      </Modal>

      <Modal
        visible={showBulkEdit}
        transparent
        animationType="fade"
        onRequestClose={onCloseBulkEdit}
      >
        <View style={styles.actionsOverlay}>
          <Pressable
            style={styles.actionsBackdrop}
            onPress={onCloseBulkEdit}
            accessibilityRole="button"
            accessibilityLabel={i18nT('common:action.close')}
          />

          <View style={styles.actionsModal}>
            <Text style={styles.actionsTitle}>{i18nT('map:components.UserPoints.PointsListBulkModals.izmenit_vybrannye_ad179ef8')}</Text>

            <FormFieldWithValidation label={i18nT('map:components.UserPoints.PointsListBulkModals.status_735b7b60')}>
              <SimpleMultiSelect
                data={Object.entries(STATUS_LABELS).map(([value, label]) => ({ value, label }))}
                value={bulkStatus ? [bulkStatus] : []}
                onChange={(vals) => {
                  const next = (vals[vals.length - 1] as PointStatus | undefined) ?? undefined;
                  onBulkStatusChange(next ?? null);
                }}
                labelField="label"
                valueField="value"
                search={false}
              />
            </FormFieldWithValidation>

            <ButtonGroup align="end" style={styles.modalSpacing}>
              <Button
                label={i18nT('common:action.cancel')}
                onPress={onCloseBulkEdit}
                accessibilityLabel={i18nT('common:action.cancel')}
                variant="ghost"
              />
              <Button
                label={i18nT('map:components.UserPoints.PointsListBulkModals.primenit_51a90795')}
                onPress={onApplyBulkEdit}
                disabled={isBulkWorking || selectedCount === 0}
                loading={isBulkWorking}
                accessibilityLabel={i18nT('map:components.UserPoints.PointsListBulkModals.primenit_51a90795')}
              />
            </ButtonGroup>
          </View>
        </View>
      </Modal>

      <Modal
        visible={showConfirmDeleteSelected}
        transparent
        animationType="fade"
        onRequestClose={onCloseConfirmDeleteSelected}
      >
        <View style={styles.actionsOverlay}>
          <Pressable
            style={styles.actionsBackdrop}
            onPress={onCloseConfirmDeleteSelected}
            accessibilityRole="button"
            accessibilityLabel={i18nT('common:action.close')}
          />
          <View style={styles.actionsModal}>
            <Text style={styles.actionsTitle}>{i18nT('map:components.UserPoints.PointsListBulkModals.udalit_vybrannye_e97d9bbe')}</Text>
            <Text style={styles.modalSubtext}>{i18nT('map:components.UserPoints.PointsListBulkModals.budut_udaleny_625a665a', { value1: selectedCount })}</Text>

            <ButtonGroup align="end" style={styles.modalSpacing}>
              <Button
                label={i18nT('common:action.cancel')}
                onPress={onCloseConfirmDeleteSelected}
                accessibilityLabel={i18nT('common:action.cancel')}
                variant="ghost"
              />
              <Button
                label={i18nT('common:action.delete')}
                onPress={onDeleteSelected}
                disabled={isBulkWorking}
                loading={isBulkWorking}
                accessibilityLabel={i18nT('common:action.delete')}
                variant="danger"
              />
            </ButtonGroup>
          </View>
        </View>
      </Modal>

      <Modal
        visible={showConfirmDeleteAll}
        transparent
        animationType="fade"
        onRequestClose={onCloseConfirmDeleteAll}
      >
        <View style={styles.actionsOverlay}>
          <Pressable
            style={styles.actionsBackdrop}
            onPress={onCloseConfirmDeleteAll}
            accessibilityRole="button"
            accessibilityLabel={i18nT('common:action.close')}
          />
          <View style={styles.actionsModal}>
            <Text style={styles.actionsTitle}>{i18nT('map:components.UserPoints.PointsListBulkModals.udalit_vse_tochki_e0facc9e')}</Text>
            <Text style={styles.modalSubtext}>{i18nT('map:components.UserPoints.PointsListBulkModals.eto_deystvie_nelzya_otmenit_f93bb176')}</Text>

            <ButtonGroup align="end" style={styles.modalSpacing}>
              <Button
                label={i18nT('common:action.cancel')}
                onPress={onCloseConfirmDeleteAll}
                accessibilityLabel={i18nT('common:action.cancel')}
                variant="ghost"
              />
              <Button
                label={i18nT('map:components.UserPoints.PointsListBulkModals.udalit_vse_faada381')}
                onPress={onDeleteAll}
                disabled={isBulkWorking}
                loading={isBulkWorking}
                accessibilityLabel={i18nT('map:components.UserPoints.PointsListBulkModals.udalit_vse_faada381')}
                variant="danger"
              />
            </ButtonGroup>
          </View>
        </View>
      </Modal>
    </>
  );
};
