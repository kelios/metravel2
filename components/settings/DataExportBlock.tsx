import { useEffect, useMemo, useRef } from 'react';
import { AccessibilityInfo, Platform, StyleSheet, Text } from 'react-native';
import Button from '@/components/ui/Button';
import ButtonGroup from '@/components/ui/ButtonGroup';
import { useDataExport, type DataExportView } from '@/hooks/useDataExport';
import { useThemedColors } from '@/hooks/useTheme';
import { formatDate, translate as i18nT } from '@/i18n';

const formatDay = (value: string) => formatDate(value, { day: 'numeric', month: 'long', year: 'numeric' });

const describeStatus = ({ archive, readFailed, operation }: DataExportView): string => {
    if (archive === undefined) {
        return readFailed && operation !== 'reading'
            ? i18nT('profile:components.settings.DataOwnershipSection.exportStatusFailed')
            : i18nT('profile:components.settings.DataOwnershipSection.exportStatusReading');
    }
    if (archive === null) return i18nT('profile:components.settings.DataOwnershipSection.exportStatusNone');
    const value1 = formatDay(archive.requestedAt);
    if (archive.status === 'ready') {
        return i18nT('profile:components.settings.DataOwnershipSection.exportStatusReady', {
            value1,
            value2: formatDate(archive.expiresAt, { day: 'numeric', month: 'long' }),
            value3: formatDate(archive.expiresAt, { hour: '2-digit', minute: '2-digit' }),
        });
    }
    return archive.status === 'expired'
        ? i18nT('profile:components.settings.DataOwnershipSection.exportStatusExpired', { value1 })
        : i18nT('profile:components.settings.DataOwnershipSection.exportStatusPending', { value1 });
};

/**
 * Архив данных в карточке «Мои данные»: состояние последнего запроса и пара
 * «собрать / действие по состоянию». Строка и ряд есть с первого кадра — иначе
 * кнопки удаления ниже уезжали бы из-под пальца, когда приходит ответ (#4705).
 */
export default function DataExportBlock() {
    const colors = useThemedColors();
    const styles = useMemo(() => createStyles(colors), [colors]);
    const { requestArchive, downloadArchive, refresh, isAvailable, ...view } = useDataExport();
    const { archive, operation, readFailed, acted } = view;
    const status = describeStatus(view);
    // Своя загрузка кнопку не выключает (`loading` сам блокирует нажатие): на web
    // `disabled` сбросил бы с неё фокус клавиатуры, см. `ui/Button`.
    const busy = operation === 'requesting' || operation === 'downloading';

    // Android и web озвучивает live region, на iOS его нет.
    const spoken = useRef(status);
    useEffect(() => {
        if (spoken.current === status) return;
        spoken.current = status;
        if (acted && Platform.OS === 'ios') AccessibilityInfo.announceForAccessibility(status);
    }, [acted, status]);

    return (
        <>
            <Text
                style={styles.status}
                accessibilityLiveRegion={acted && Platform.OS !== 'ios' ? 'polite' : 'none'}
                testID="data-export-status"
            >
                {status}
            </Text>
            <ButtonGroup>
                <Button
                    label={archive
                        ? i18nT('profile:components.settings.DataOwnershipSection.exportBuildNew')
                        : i18nT('profile:components.settings.DataOwnershipSection.eksportirovat_moi_dannye_5dbf40a3')}
                    accessibilityLabel={operation === 'requesting'
                        ? i18nT('profile:components.settings.DataOwnershipSection.exportBuilding')
                        : undefined}
                    onPress={requestArchive}
                    loading={operation === 'requesting'}
                    disabled={!isAvailable || operation === 'downloading'}
                    variant="secondary"
                />
                {archive?.status === 'ready' ? (
                    <Button
                        label={i18nT('profile:components.settings.DataOwnershipSection.exportDownload')}
                        accessibilityLabel={operation === 'downloading'
                            ? i18nT('profile:components.settings.DataOwnershipSection.exportDownloading')
                            : i18nT('profile:components.settings.DataOwnershipSection.exportDownloadFrom', { value1: formatDay(archive.requestedAt) })}
                        onPress={downloadArchive}
                        loading={operation === 'downloading'}
                        disabled={operation === 'requesting'}
                        variant="primary"
                    />
                ) : null}
                {archive?.status === 'queued' || archive?.status === 'processing' ? (
                    <Button
                        label={i18nT('profile:components.settings.DataOwnershipSection.exportRefresh')}
                        onPress={refresh}
                        loading={operation === 'reading'}
                        disabled={busy}
                        variant="secondary"
                    />
                ) : null}
                {archive === undefined && readFailed ? (
                    <Button
                        label={i18nT('profile:components.settings.DataOwnershipSection.exportRetry')}
                        onPress={refresh}
                        loading={operation === 'reading'}
                        disabled={busy}
                        variant="secondary"
                    />
                ) : null}
            </ButtonGroup>
        </>
    );
}

const createStyles = (colors: ReturnType<typeof useThemedColors>) =>
    StyleSheet.create({
        status: { minHeight: 32, fontSize: 12, lineHeight: 16, color: colors.textMuted },
    });
