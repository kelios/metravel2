// components/trips/planning/PlannerPageScrollView.tsx
// #2058: страничный скролл экрана поездки с входом «прокрути к узлу». На web
// узел сам делает `scrollIntoView`; у native `View` его нет, и `[⌖]` дня в
// мобильном списке поднимает страницу к карте через этот контекст:
// `measureLayout` относительно содержимого ScrollView → `scrollTo`.
import React, { createContext, useCallback, useContext, useLayoutEffect, useMemo, useRef } from 'react';
import { type ScrollViewInstance, Keyboard, Platform, type ScrollViewProps, type ViewInstance } from 'react-native';

import KeyboardFormScrollView from '@/components/ui/KeyboardFormScrollView';

type ScrollToNode = (node: ViewInstance | null, current?: () => boolean) => void;

const PlannerPageScrollContext = createContext<ScrollToNode | null>(null);

export const usePlannerPageScrollTo = (): ScrollToNode | null => useContext(PlannerPageScrollContext);

// One measurement intent at a time for the committed outer native scroller.
// A delayed callback from another day, a discarded child or old mount cannot
// interrupt the latest user navigation or act on a replacement scroll owner.
export function createPlannerPageScrollController(
  getScroll: () => ScrollViewInstance | null,
  getInner: () => ViewInstance | null,
) {
  let revision = 0;
  const cancel = () => { revision++; };
  const scrollToNode: ScrollToNode = (node, current = () => true) => {
    const request = ++revision;
    const inner = getInner();
    const scroll = getScroll();
    if (!node || !inner || !scroll || !current()) return;
    node.measureLayout(inner, (_x, y) => {
      if (request === revision && current() && getScroll() === scroll && getInner() === inner && Number.isFinite(y)) {
        scroll.scrollTo({ y: Math.max(0, y), animated: true });
      }
    }, () => undefined);
  };
  return { scrollToNode, cancel };
}

export default function PlannerPageScrollView({ children, ...props }: ScrollViewProps) {
  const scrollRef = useRef<ScrollViewInstance>(null);
  const innerRef = useRef<ViewInstance>(null);
  const controller = useMemo(() => createPlannerPageScrollController(() => scrollRef.current, () => innerRef.current), []);
  useLayoutEffect(() => controller.cancel, [controller]);
  const scrollToNode = useCallback<ScrollToNode>((node, current) => {
    // #5557: пока клавиатура открыта, страница держит над ней поле в фокусе и
    // вернулась бы к нему от карты или дня. Переход к узлу ввод заканчивает.
    if (Platform.OS !== 'web') Keyboard.dismiss();
    controller.scrollToNode(node, current);
  }, [controller]);

  return (
    <PlannerPageScrollContext.Provider value={scrollToNode}>
      <KeyboardFormScrollView
        ref={scrollRef}
        // RN-Web этот проп не знает и отдал бы его в DOM; web скроллит сам узел.
        {...(Platform.OS === 'web' ? {} : { innerViewRef: innerRef })}
        // #2072: кнопки оформления под полем описания нажимаются при открытой
        // клавиатуре. С дефолтным 'never' первое касание только прятало
        // клавиатуру, и кнопка срабатывала со второго раза. Пустое место
        // страницы клавиатуру по-прежнему прячет.
        keyboardShouldPersistTaps="handled"
        {...props}
      >
        {children}
      </KeyboardFormScrollView>
    </PlannerPageScrollContext.Provider>
  );
}
