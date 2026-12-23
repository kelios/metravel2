import { useEffect, useLayoutEffect, useRef } from 'react';
import { Platform } from 'react-native';

import { scrollOwnerBy } from '@/hooks/useWebScrollDelegation';

const useIsomorphicLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;

type ScrollViewTarget = {
    scrollTo: (options: { y: number; animated: boolean }) => void;
    getScrollableNode?: () => unknown;
};

/** Телефонный список каталога в приложении: у `FlatList` нет `scrollTo`. */
type ListTarget = {
    scrollToOffset: (options: { offset: number; animated: boolean }) => void;
};

type ScrollToTopTarget = ScrollViewTarget | ListTarget;

/**
 * На web у колонки каталога стоит `scroll-behavior: smooth`, и он действует на
 * программную прокрутку: `scrollTo({ animated: false })` либо анимирует путь через
 * прежнюю позицию, либо не сдвигает колонку вовсе. Мгновенный путь один на проект —
 * `scrollOwnerBy`, присваивание `scrollTop` со снятым на время smooth.
 */
function scrollCatalogToTop(target: ScrollToTopTarget): void {
    // Условие по платформе стоит прямо в `if`: web-сборка выбрасывает ветку целиком,
    // и чанк каталога на сайте не растёт.
    if (Platform.OS !== 'web' && 'scrollToOffset' in target) {
        target.scrollToOffset({ offset: 0, animated: false });
        return;
    }
    // Список приложения обработан выше, на web его нет — дальше только `ScrollView`.
    // Тип приводится на месте: промежуточная переменная осталась бы в web-чанке.
    if (Platform.OS === 'web' && typeof HTMLElement !== 'undefined') {
        const node = (target as ScrollViewTarget).getScrollableNode?.();
        if (node instanceof HTMLElement) {
            scrollOwnerBy(node, -node.scrollTop);
            return;
        }
    }
    (target as ScrollViewTarget).scrollTo({ y: 0, animated: false });
}

/**
 * Новая выборка каталога (место, подборка, поиск, область карты, порядок) начинается
 * с первой карточки. Без сброса прокрутка остаётся от прежней выдачи: после длинного
 * списка короткий срез открывался на последней карточке — браузер прижимал смещение
 * к новому концу, и под заголовком «3 квеста» был виден один.
 *
 * Ключ — условия выдачи, а не её длина: догрузка данных и рост окна сетки положение
 * читателя не трогают. Первый показ не прокручивается.
 */
export function useQuestCatalogScrollReset<T extends ScrollToTopTarget>(selectionKey: string) {
    const scrollRef = useRef<T | null>(null);
    const appliedKeyRef = useRef(selectionKey);

    useIsomorphicLayoutEffect(() => {
        if (appliedKeyRef.current === selectionKey) return;
        appliedKeyRef.current = selectionKey;
        if (scrollRef.current) scrollCatalogToTop(scrollRef.current);
    }, [selectionKey]);

    return scrollRef;
}
