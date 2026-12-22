import { View, Text } from 'react-native';
import Feather from '@expo/vector-icons/Feather';

import Button from '@/components/ui/Button';
import ButtonGroup from '@/components/ui/ButtonGroup';
import type { useThemedColors } from '@/hooks/useTheme';
import type { createSettingsStyles } from '@/components/screens/settings/settings.styles';
import { translate as i18nT } from '@/i18n'


type Colors = ReturnType<typeof useThemedColors>;
type Styles = ReturnType<typeof createSettingsStyles>;

interface AccountSectionProps {
    styles: Styles;
    colors: Colors;
    username?: string | null;
    handleLogout: () => void;
    handleDeleteAccount: () => void;
}

export default function AccountSection({
    styles,
    colors,
    username,
    handleLogout,
    handleDeleteAccount,
}: AccountSectionProps) {
    return (
        <View style={styles.card}>
            <View style={styles.cardRow}>
                <View style={styles.cardIcon}>
                    <Feather name="user" size={18} color={colors.primaryDark} />
                </View>
                <View style={styles.cardText}>
                    <Text style={styles.cardTitle}>{username || i18nT('profile:components.settings.AccountSection.defaultUserName')}</Text>
                    <Text style={styles.cardMeta}>{i18nT('profile:components.settings.AccountSection.vy_voshli_v_akkaunt_903ff030')}</Text>
                </View>
            </View>

            <ButtonGroup>
                <Button
                    label={i18nT('profile:components.settings.AccountSection.udalit_akkaunt_35f7b30c')}
                    onPress={handleDeleteAccount}
                    variant="danger-outline"
                    icon={<Feather name="user-x" size={18} color={colors.danger} />}
                />
                <Button
                    label={i18nT('profile:components.settings.AccountSection.vyyti_790a2d1c')}
                    onPress={handleLogout}
                    variant="danger-outline"
                    icon={<Feather name="log-out" size={18} color={colors.danger} />}
                    accessibilityLabel={i18nT('profile:components.settings.AccountSection.vyyti_iz_akkaunta_30eec566')}
                />
            </ButtonGroup>
        </View>
    );
}
