import { View, StyleSheet } from 'react-native';
import Chip from '@/components/ui/Chip';
import type { MessageFolder } from '@/api/messages';
import { useTranslation } from '@/i18n/LocaleProvider';
import { DESIGN_TOKENS } from '@/constants/designSystem';

export default function MessageFolderTabs({ folder, onChange, disabled }: {
    folder: MessageFolder;
    onChange: (folder: MessageFolder) => void;
    disabled: boolean;
}) {
    const { t } = useTranslation();
    return <View style={styles.tabs} testID="messages-folder-tabs">
        <Chip label={t('messages:archive.inbox')} selected={folder === 'inbox'}
            disabled={disabled} onPress={() => onChange('inbox')} />
        <Chip label={t('messages:archive.folder')} selected={folder === 'archive'}
            disabled={disabled} onPress={() => onChange('archive')} />
    </View>;
}

const styles = StyleSheet.create({ tabs: { flexDirection: 'row', flexWrap: 'wrap', gap: DESIGN_TOKENS.spacing.xs, paddingHorizontal: DESIGN_TOKENS.spacing.sm, paddingVertical: DESIGN_TOKENS.spacing.xs } });
