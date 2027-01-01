import { Suspense, useState } from 'react';
import { View } from 'react-native';

import Button from '@/components/ui/Button';
import { translate as i18nT } from '@/i18n';
import { lazyWithRetry } from '@/utils/chunkReload';
import { QUEST_REQUEST_ROW_STYLE } from './QuestsScreen.helpers';

const QuestRequestDialog = lazyWithRetry(() => import('@/components/quests/QuestRequestDialog'));

/** Просьба о квесте (#5537): действие для пустого состояния и окно, которое грузится по нажатию. */
export function useQuestRequest(search: string, filters: string) {
    const [visible, setVisible] = useState(false);
    const [opened, setOpened] = useState(false);
    return {
        action: {
            label: i18nT('quests:components.quests.QuestRequestDialog.title'),
            onPress: () => { setOpened(true); setVisible(true); },
            testID: 'quest-request-open',
        },
        // Закрытое окно остаётся смонтированным: случайное закрытие не стирает текст.
        // Новый запрос — новая просьба.
        dialog: opened ? (
            <Suspense fallback={null}>
                <QuestRequestDialog
                    key={`${search}|${filters}`}
                    visible={visible}
                    onClose={() => setVisible(false)}
                    search={search}
                    filters={filters}
                />
            </Suspense>
        ) : null,
    };
}

/** Одна кнопка между заголовком «похожие квесты» и сеткой. */
export function QuestRequestRow({ request }: { request: ReturnType<typeof useQuestRequest> }) {
    return (
        <View style={QUEST_REQUEST_ROW_STYLE}>
            <Button {...request.action} variant="soft" size="sm" />
            {request.dialog}
        </View>
    );
}
