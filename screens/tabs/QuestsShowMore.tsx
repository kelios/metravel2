import { useCallback, useEffect, useRef, type RefObject } from 'react';
import { StyleSheet, View } from 'react-native';

import Button from '@/components/ui/Button';
import { DESIGN_TOKENS } from '@/constants/designSystem';
import { translate as i18nT } from '@/i18n'
import { formatInteger } from '@/i18n/format';
import { queueAnalyticsEvent } from '@/utils/analytics';

import { focusQuestGridItem, nextManualRevealCount } from './questGridReveal';

type Props = {
    /** Сколько карточек сетки уже показано. */
    visibleCount: number;
    /** Размер выборки каталога. */
    total: number;
    /** Порция сетки: её размер знает панель каталога. */
    pageSize: number;
    onReveal: (next: number) => void;
    /** Сетка каталога: после последней порции фокус уходит на первую новую карточку. */
    gridRef: RefObject<unknown>;
    fullWidth: boolean;
};

/**
 * «Показать ещё» под сеткой каталога квестов (#4371). Кнопка нужна после первой
 * порции и работает только по действию посетителя, поэтому вместе с событием
 * аналитики и переносом фокуса живёт ленивым чанком, а не в стартовом
 * `__shared:quests-catalog`. Компонент остаётся смонтированным и без кнопки:
 * перенос фокуса случается в том же проходе, где последняя порция её убирает.
 */
export default function QuestsShowMore({ visibleCount, total, pageSize, onReveal, gridRef, fullWidth }: Props) {
    const hidden = Math.max(0, total - visibleCount);
    // Кнопка, которая остаётся, держит фокус сама; последняя порция её убирает —
    // тогда фокус уходит на первую раскрытую карточку (эффект ниже).
    const focusRevealedIndexRef = useRef<number | null>(null);

    const showMore = useCallback(() => {
        const next = nextManualRevealCount(visibleCount, total, pageSize);
        if (next >= total) focusRevealedIndexRef.current = visibleCount;
        onReveal(next);
        queueAnalyticsEvent('quest_catalog_show_more', {
            // Окно растёт целыми порциями от первой, поэтому `next` кратно порции.
            pages_revealed: next / pageSize,
            remaining: Math.max(0, total - next),
        });
    }, [onReveal, pageSize, total, visibleCount]);

    useEffect(() => {
        const index = focusRevealedIndexRef.current;
        if (index == null) return;
        focusRevealedIndexRef.current = null;
        focusQuestGridItem(gridRef.current, index);
    }, [gridRef, visibleCount]);

    if (hidden <= 0) return null;

    return (
        <View style={styles.wrap}>
            <Button
                label={i18nT('quests:screens.tabs.QuestsContentPanel.showMore', {
                    value1: formatInteger(Math.min(pageSize, hidden)),
                    value2: formatInteger(hidden),
                })}
                onPress={showMore}
                variant="outline"
                size="md"
                fullWidth={fullWidth}
                testID="quests-show-more"
            />
        </View>
    );
}

const styles = StyleSheet.create({
    // Под сеткой, до FAQ и указателя стран.
    wrap: {
        alignItems: 'center',
        marginTop: DESIGN_TOKENS.spacing.lg,
    },
});
