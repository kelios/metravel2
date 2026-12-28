import { performSectionElementScroll, scrollWebSection } from '@/utils/webSectionScrollAdapter';

const dimensions = (node: HTMLElement, top: number) => {
  Object.defineProperties(node, { scrollHeight: { value: 1000 }, clientHeight: { value: 200 } });
  node.getBoundingClientRect = () => ({ top }) as DOMRect;
};

it('ignores a detached anchor and an unrelated scroll-ref; selects the actual container', () => {
  document.body.innerHTML = '<div id="wrong" style="overflow-y:auto"></div><div id="right" style="overflow-y:auto"><section id="target"></section></div>';
  const wrong = document.getElementById('wrong')!, right = document.getElementById('right')!, target = document.getElementById('target')!;
  dimensions(wrong, 0); dimensions(right, 0); dimensions(target, 100);
  const scroll = jest.fn();
  const env = { document, window, resolveOffset: () => 10, nativeScrollTo: scroll };
  expect(scrollWebSection('description', { _nativeNode: document.createElement('div') }, { getScrollableNode: () => wrong }, env)).toBe(false);
  expect(scrollWebSection('description', { _domNode: target }, { getScrollableNode: () => wrong }, env)).toBe(true);
  expect(target.dataset.sectionKey).toBe('description');
  expect(scroll.mock.instances[0]).toBe(right);
  expect(scroll).toHaveBeenCalledWith({ top: 90, behavior: 'smooth' });
});

it('does not interrupt native smooth animation with legacy scrollTop fallback', () => {
  const node = document.createElement('div');
  node.scrollTo = jest.fn();
  const nativeScrollTo = jest.fn();
  expect(performSectionElementScroll(node, 50, nativeScrollTo)).toBe(true);
  expect(nativeScrollTo).toHaveBeenCalledWith({ top: 50, behavior: 'smooth' });
  expect(node.scrollTo).not.toHaveBeenCalled();
  expect(node.scrollTop).toBe(0);
});

it('supports legacy signatures and assignment when no native method is available', () => {
  const node = document.createElement('div');
  node.scrollTo = jest.fn((options: ScrollToOptions & { y?: number }) => { if (options.y !== undefined) node.scrollTop = options.y; }) as typeof node.scrollTo;
  expect(performSectionElementScroll(node, 70)).toBe(true);
  expect(node.scrollTop).toBe(70);
  node.scrollTo = jest.fn(() => { throw new Error('Unsupported'); });
  expect(performSectionElementScroll(node, 20)).toBe(true);
  expect(node.scrollTop).toBe(20);
});

it('interrupts an earlier smooth animation even when its current frame equals the instant goal', () => {
  const node = document.createElement('div');
  node.scrollTop = 90;
  let pending = true;
  const nativeScrollTo = jest.fn(function (this: Element, options: ScrollToOptions) {
    if (options.behavior === 'instant') pending = false;
    node.scrollTop = options.top ?? 0;
  });
  expect(performSectionElementScroll(node, 90, nativeScrollTo, 'instant')).toBe(true);
  expect(nativeScrollTo).toHaveBeenCalledWith({ top: 90, behavior: 'instant' });
  expect(pending).toBe(false);
});
