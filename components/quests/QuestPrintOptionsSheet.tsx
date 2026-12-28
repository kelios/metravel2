import { useState } from 'react';
import { Pressable, ScrollView, Text } from 'react-native';
import BottomSheet from '@/components/ui/BottomSheet';
import Button from '@/components/ui/Button';
import { useTranslation } from '@/i18n/LocaleProvider';
import { useThemedColors } from '@/hooks/useTheme';
import { DESIGN_TOKENS } from '@/constants/designSystem';
import { DEFAULT_QUEST_PRINT_FORMAT, QUEST_PRINT_AUDIENCES, QUEST_PRINT_NAVIGATORS, QUEST_PRINT_TEXT_SIZES, type QuestPrintFormat } from '@/utils/questPrintOptions';

export default function QuestPrintOptionsSheet({ onClose, onPrint }: { onClose: () => void; onPrint: (format: QuestPrintFormat) => void }) {
  const { t } = useTranslation();
  const colors = useThemedColors();
  const audienceLabels = { combined: t('common:questPrint.combined'), player: t('common:questPrint.player'), host: t('common:questPrint.host') };
  const navigationLabels = { all: t('common:questPrint.nav.all'), google: t('common:questPrint.nav.google'), yandex: t('common:questPrint.nav.yandex'), organic: t('common:questPrint.nav.organic'), none: t('common:questPrint.nav.none') };
  const textSizeLabels = { standard: t('common:questPrint.text.standard'), large: t('common:questPrint.text.large') };
  const [format, setFormat] = useState(DEFAULT_QUEST_PRINT_FORMAT);
  return <BottomSheet visible ownScroll onClose={onClose} title={t('common:questPrint.settings')}>
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: DESIGN_TOKENS.spacing.sm }}>
      <Text style={{ color: colors.text, fontWeight: '700' }}>{t('common:questPrint.audience')}</Text>
      {QUEST_PRINT_AUDIENCES.map(audience => <Pressable key={audience} testID={`quest-print-audience-${audience}`}
        accessibilityRole="radio" accessibilityState={{ checked: format.audience === audience }}
        onPress={() => setFormat(previous => ({ ...previous, audience }))}
        style={{ borderWidth: 1, borderColor: format.audience === audience ? colors.primaryDark : colors.border, padding: 12, borderRadius: 10 }}>
        <Text style={{ color: colors.text }}>{audienceLabels[audience]}</Text>
      </Pressable>)}
      {format.audience !== 'host' && <>
        <Text style={{ color: colors.text, fontWeight: '700' }}>{t('common:questPrint.navigation')}</Text>
        {QUEST_PRINT_NAVIGATORS.map(navigation => <Pressable key={navigation} testID={`quest-print-navigation-${navigation}`}
          accessibilityRole="radio" accessibilityState={{ checked: (format.navigation ?? 'all') === navigation }}
          onPress={() => setFormat(previous => ({ ...previous, navigation }))}
          style={{ borderWidth: 1, borderColor: (format.navigation ?? 'all') === navigation ? colors.primaryDark : colors.border, padding: 12, borderRadius: 10 }}>
          <Text style={{ color: colors.text }}>{navigationLabels[navigation]}</Text>
        </Pressable>)}
      </>}
      <Text style={{ color: colors.text, fontWeight: '700' }}>{t('common:questPrint.textSize')}</Text>
      {QUEST_PRINT_TEXT_SIZES.map(textSize => <Pressable key={textSize} testID={`quest-print-text-${textSize}`}
        accessibilityRole="radio" accessibilityState={{ checked: (format.textSize ?? 'standard') === textSize }}
        onPress={() => setFormat(previous => ({ ...previous, textSize }))}
        style={{ borderWidth: 1, borderColor: (format.textSize ?? 'standard') === textSize ? colors.primaryDark : colors.border, padding: 12, borderRadius: 10 }}>
        <Text style={{ color: colors.text }}>{textSizeLabels[textSize]}</Text>
      </Pressable>)}
      <Button testID="quest-print-prepare" label={t('common:questPrint.prepare')} onPress={() => onPrint(format)} />
    </ScrollView>
  </BottomSheet>;
}
