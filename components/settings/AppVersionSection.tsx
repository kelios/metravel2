import { useRef, useState } from 'react';
import { View, Text, Platform } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import Feather from '@expo/vector-icons/Feather';

import type { AppVersionInfo } from '@/utils';
import type { useThemedColors } from '@/hooks/useTheme';
import type { createSettingsStyles } from '@/components/screens/settings/settings.styles';
import { translate as i18nT } from '@/i18n'
import { useLocale, useTranslation } from '@/i18n/LocaleProvider'
import Button from '@/components/ui/Button'
import { formatNativeSupportDiagnostics } from '@/utils/nativeSupportDiagnostics'
import { showToast } from '@/utils/toast'


type Colors = ReturnType<typeof useThemedColors>;
type Styles = ReturnType<typeof createSettingsStyles>;

interface AppVersionSectionProps {
    styles: Styles;
    colors: Colors;
    versionInfo: AppVersionInfo;
}

export default function AppVersionSection({ styles, colors, versionInfo }: AppVersionSectionProps) {
    const { locale } = useLocale();
    const { t } = useTranslation();
    const [copying, setCopying] = useState(false);
    const copyInProgress = useRef(false);
    const isNative = Platform.OS === 'ios' || Platform.OS === 'android';

    async function copyDiagnostics() {
        if (!isNative || copyInProgress.current) return;
        const text = formatNativeSupportDiagnostics({
            appVersion: versionInfo.appVersion,
            buildVersion: versionInfo.buildVersion,
            platform: Platform.OS,
            osVersion: Platform.Version,
            locale,
        });
        if (!text) return;
        copyInProgress.current = true;
        setCopying(true);
        try {
            const copied = await Clipboard.setStringAsync(text);
            if (!copied) throw new Error('Clipboard refused write');
            showToast({ type: 'success', text1: t('common:supportDiagnostics.copied') });
        } catch {
            showToast({ type: 'error', text1: t('common:supportDiagnostics.failed') });
        } finally {
            copyInProgress.current = false;
            setCopying(false);
        }
    }

    return (
        <View style={styles.card} testID="app-version-card">
            <View style={styles.cardRow}>
                <View style={styles.cardIcon}>
                    <Feather name="info" size={18} color={colors.primaryDark} />
                </View>
                <View style={styles.cardText}>
                    <Text style={styles.cardTitle}>{i18nT('profile:components.settings.AppVersionSection.versiya_prilozheniya_2081ca7b')}</Text>
                    <Text style={styles.cardMeta}>{versionInfo.displayVersion}</Text>
                    {versionInfo.packageName ? (
                        <Text style={styles.cardMeta}>{i18nT('profile:components.settings.AppVersionSection.paket_3e680e0f', { value1: versionInfo.packageName })}</Text>
                    ) : null}
                </View>
            </View>
            {isNative ? (
                <Button
                    label={t('common:supportDiagnostics.copy')}
                    accessibilityHint={t('common:supportDiagnostics.hint')}
                    variant="secondary"
                    size="sm"
                    fullWidth
                    loading={copying}
                    onPress={copyDiagnostics}
                />
            ) : null}
        </View>
    );
}
