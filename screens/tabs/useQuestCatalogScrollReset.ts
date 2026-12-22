import { useEffect, useLayoutEffect, useRef } from 'react';
import { Platform } from 'react-native';

import { scrollOwnerBy } from '@/hooks/useWebScrollDelegation';

const useIsomorphicLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;

type ScrollToTopTarget = {
    scrollTo: (options: { y: number; animated: boolean }) => void;
    getScrollableNode?: () => unknown;
};

/**
 * На web у колонки каталога стоит `scroll-behavior: smooth`, и он действует на
 * программную прокрутку: `scrollTo({ animated: false })` либо анимирует путь через
 * прежнюю позицию, либо не сдвигает колонку вовсе. Мгновенный путь один на проект —
 * `scrollOwnerBy`, присваивание `scrollTop` со снятым на время smooth.
 */
function scrollCatalogToTop(target: ScrollToTopTarget): void {
    if (Platform.OS === 'web' && typeof HTMLElement !== 'undefined') {
        const node = target.getScrollableNode?.();
        if (node instanceof HTMLElement) {
            scrollOwnerBy(node, -node.scrollTop);
            return;
        }
    }
    target.scrollTo({ y: 0, animated: false });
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
