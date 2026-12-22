import { useMemo } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import Feather from '@expo/vector-icons/Feather';
import { useThemedColors } from '@/hooks/useTheme';
import { DESIGN_TOKENS } from '@/constants/designSystem';
import Button from '@/components/ui/Button';
import ButtonGroup from '@/components/ui/ButtonGroup';
import { useDataOwnership } from '@/hooks/useDataOwnership';
import { translate as i18nT } from '@/i18n'


/**
 * Управление своими данными: экспорт архива, удаление переписки и авторских
 * путешествий, отзыв согласий. Сохранённые маршруты («Хочу поехать») сюда не
 * входят — их чистит свой экран. Встраивается в settings.tsx в секцию
 * «Приватность и данные».
 */
export default function DataOwnershipSection() {
    const colors = useThemedColors();
    const styles = useMemo(() => createStyles(colors), [colors]);
    const {
        exportData,
        deleteMessages,
        deleteTravels,
        revokeConsents,
        isExporting,
        isDeletingMessages,
        isDeletingTravels,
        isRevokingConsents,
    } = useDataOwnership();

    return (
        <View style={styles.card}>
            <View style={styles.cardRow}>
                <View style={styles.cardIcon}>
                    <Feather name="download-cloud" size={18} color={colors.primaryDark} />
                </View>
                <View style={styles.cardText}>
                    <Text style={styles.cardTitle}>{i18nT('profile:components.settings.DataOwnershipSection.moi_dannye_12de8ed5')}</Text>
                    <Text style={styles.cardMeta}>{i18nT('profile:components.settings.DataOwnershipSection.eksport_i_udalenie_vashih_dannyh_4ea20ef6')}</Text>
                </View>
            </View>

            {/*
              * Пары без иконок: подпись называет действие сама, а с иконкой ряд не
              * помещался на телефоне 320 ни в одной из пяти локалей.
              */}
            <ButtonGroup>
                <Button
                    label={i18nT('profile:components.settings.DataOwnershipSection.otozvat_soglasiya_a71fe389')}
                    onPress={revokeConsents}
                    loading={isRevokingConsents}
                    disabled={isRevokingConsents}
                    variant="secondary"
                    accessibilityLabel={isRevokingConsents ? i18nT('profile:components.settings.DataOwnershipSection.otzyvaem_cc9508e0') : i18nT('profile:components.settings.DataOwnershipSection.otozvat_soglasiya_a71fe389')}
                />
                <Button
                    label={i18nT('profile:components.settings.DataOwnershipSection.eksportirovat_moi_dannye_5dbf40a3')}
                    accessibilityLabel={isExporting ? i18nT('profile:components.settings.DataOwnershipSection.zaprashivaem_c12db78a') : undefined}
                    onPress={exportData}
                    loading={isExporting}
                    disabled={isExporting}
                    variant="secondary"
                />
            </ButtonGroup>

            <View style={styles.divider} />

            {/*
              * Кнопка зовёт `DELETE /user/data/authored-content/`: ручка удаляет все
              * путешествия автора вместе с фото и треками. Подпись обязана называть
              * последствие, а не «маршруты»; сноска отделяет действие от сохранённых
              * маршрутов, которые чистятся на экране «Хочу поехать».
              */}
            <ButtonGroup>
                <Button
                    variant="danger-outline"
                    onPress={deleteMessages}
                    loading={isDeletingMessages}
                    disabled={isDeletingMessages}
                    label={i18nT('profile:components.settings.DataOwnershipSection.udalit_perepisku_eb5f6cf8')}
                    accessibilityLabel={i18nT('profile:components.settings.DataOwnershipSection.udalit_perepisku_eb5f6cf8')}
                />
                <Button
                    variant="danger-outline"
                    onPress={deleteTravels}
                    loading={isDeletingTravels}
                    disabled={isDeletingTravels}
                    label={i18nT('profile:components.settings.DataOwnershipSection.deleteTravelsLabel')}
                    accessibilityLabel={i18nT('profile:components.settings.DataOwnershipSection.deleteTravelsLabel')}
                />
            </ButtonGroup>
            <Text style={styles.actionHint}>
                {i18nT('profile:components.settings.DataOwnershipSection.deleteTravelsHint')}
            </Text>
        </View>
    );
}

const createStyles = (colors: ReturnType<typeof useThemedColors>) =>
    StyleSheet.create({
        card: {
            backgroundColor: colors.surface,
            borderRadius: DESIGN_TOKENS.radii.lg,
            borderWidth: 1,
            borderColor: colors.border,
            padding: 14,
            gap: 12,
        },
        cardRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
        cardIcon: {
            width: 36,
            height: 36,
            borderRadius: DESIGN_TOKENS.radii.pill,
            backgroundColor: colors.primarySoft,
            alignItems: 'center',
            justifyContent: 'center',
        },
        cardText: { flex: 1 },
        cardTitle: { fontSize: 15, fontWeight: '700', color: colors.text },
        cardMeta: { marginTop: 2, fontSize: 12, color: colors.textMuted },
        actionHint: { marginTop: -4, fontSize: 12, lineHeight: 16, color: colors.textMuted },
        divider: { height: 1, backgroundColor: colors.border, marginVertical: 2 },
    });
