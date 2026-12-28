import { lazy, Suspense, useRef, useState } from 'react';
import { Platform, StyleSheet, Text, TextInput, View, type ViewInstance } from 'react-native';
import Feather from '@expo/vector-icons/Feather';
import Button from '@/components/ui/Button';
import ButtonGroup from '@/components/ui/ButtonGroup';
import IconButton from '@/components/ui/IconButton';
import { useThemedColors } from '@/hooks/useTheme';
import { translate as t } from '@/i18n';
import { historyFilterParams, type HistoryFilter } from '@/api/viewHistoryPage';

const MiniCalendar = lazy(() => import('@/components/calendar/MiniCalendar'));

export const EMPTY_HISTORY_FILTER: HistoryFilter = { search: '', dateFrom: '', dateTo: '' };
const labels = () => ({
    title: t('sharedStatic:history.filter.title'), scope: t('sharedStatic:history.filter.scope'), search: t('sharedStatic:history.filter.search'),
    dateFrom: t('sharedStatic:history.filter.dateFrom'), dateTo: t('sharedStatic:history.filter.dateTo'),
    calendarFrom: t('sharedStatic:history.filter.calendarFrom'), calendarTo: t('sharedStatic:history.filter.calendarTo'),
    invalid: t('sharedStatic:history.filter.invalid'), reset: t('sharedStatic:history.filter.reset'), resetAll: t('sharedStatic:history.filter.resetAll'), apply: t('sharedStatic:history.filter.apply'),
});

export default function HistoryFilters({ draft, applied, compact, expanded, onToggle, onDraft, onApply, onReset }: { draft: HistoryFilter; applied: HistoryFilter | null; compact: boolean; expanded: boolean; onToggle: () => void; onDraft: (filter: HistoryFilter) => void; onApply: (filter: HistoryFilter) => void; onReset: () => void }) {
    const colors = useThemedColors();
    const text = labels();
    const [calendar, setCalendar] = useState<'dateFrom' | 'dateTo' | null>(null);
    const toggleRef = useRef<ViewInstance>(null);
    const [invalid, setInvalid] = useState(false);
    const activeCount = applied ? Number(Boolean(applied.search.trim())) + Number(Boolean(applied.dateFrom)) + Number(Boolean(applied.dateTo)) : 0;
    const toggleLabel = activeCount ? `${text.title} (${activeCount})` : text.title;
    const visible = !compact || expanded;
    const update = (key: keyof HistoryFilter, value: string) => { onDraft({ ...draft, [key]: value }); setInvalid(false); };
    const apply = () => {
        if (!historyFilterParams(draft)) { setInvalid(true); return; }
        setCalendar(null);
        if (!draft.search.trim() && !draft.dateFrom && !draft.dateTo) onReset();
        else onApply({ ...draft, search: draft.search.trim() });
    };
    const reset = () => { onDraft(EMPTY_HISTORY_FILTER); setCalendar(null); setInvalid(false); onReset(); };
    const inputStyle = [styles.input, { borderColor: colors.border, color: colors.text, backgroundColor: colors.surface }];
    return (
        <View style={styles.root}>
            {compact && <ButtonGroup>
                <Button ref={toggleRef} label={toggleLabel} variant={activeCount ? 'soft' : 'outline'} size="sm"
                    expanded={expanded} testID="history-filter-toggle"
                    trailingIcon={<Feather name={expanded ? 'chevron-up' : 'chevron-down'} size={18} color={colors.text} />}
                    onPress={() => { onToggle(); setCalendar(null); }} />
                {/* The open panel has its own reset. */}
                {activeCount > 0 && !expanded && <Button iconOnly variant="ghost" size="sm" label={text.resetAll}
                    icon={<Feather name="x" size={18} color={colors.text} />} testID="history-filter-reset"
                    onPress={() => {
                        reset();
                        // The pressed button disappears; keep the keyboard position in the browser.
                        if (Platform.OS === 'web') toggleRef.current?.focus();
                    }} />}
            </ButtonGroup>}
            {visible && <>
            <Text style={{ color: colors.textMuted }}>{text.scope}</Text>
            <TextInput accessibilityLabel={text.search} placeholder={text.search} placeholderTextColor={colors.textMuted}
                style={inputStyle} value={draft.search} onChangeText={value => update('search', value)} maxLength={100} returnKeyType="search" onSubmitEditing={apply} />
            <View style={styles.dates}>
                {(['dateFrom', 'dateTo'] as const).map(field => (
                    <View key={field} style={styles.date}>
                        <Text style={{ color: colors.text }}>{text[field]}</Text>
                        <View style={styles.dateRow}>
                            <TextInput accessibilityLabel={text[field]} placeholder="YYYY-MM-DD" placeholderTextColor={colors.textMuted}
                                value={draft[field]} onChangeText={value => update(field, value)} maxLength={10} autoCapitalize="none"
                                style={[inputStyle, styles.dateInput]} />
                            <IconButton icon={<Feather name="calendar" size={18} color={colors.text} />}
                                label={text[field === 'dateFrom' ? 'calendarFrom' : 'calendarTo']} onPress={() => setCalendar(current => current === field ? null : field)} />
                        </View>
                    </View>
                ))}
            </View>
            {calendar && <Suspense fallback={<Text accessibilityLiveRegion="polite" style={{ color: colors.textMuted }}>{t('sharedStatic:history.filter.loading')}</Text>}>
                <MiniCalendar entries={[]} selectedDate={draft[calendar] || null} focusDate={draft[calendar] || null}
                    keyboardNavigation onDayPress={day => { update(calendar, day); setCalendar(null); }} />
            </Suspense>}
            {invalid && <Text accessibilityRole="alert" style={{ color: colors.text }}>{text.invalid}</Text>}
            <ButtonGroup>
                <Button label={text.reset} variant="ghost" onPress={reset} />
                <Button label={text.apply} onPress={apply} />
            </ButtonGroup>
            </>}
        </View>
    );
}
const styles = StyleSheet.create({
    root: { gap: 8, paddingBottom: 12 },
    input: { borderWidth: 1, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 8, minHeight: 44 },
    dates: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    date: { flexGrow: 1, flexBasis: 140, gap: 4 },
    dateRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
    dateInput: { flex: 1, minWidth: 104 },
});
