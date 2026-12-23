import { focusQuickJumpTarget } from '@/components/travel/details/quickJumpFocus.web';

const tick = () => new Promise(resolve => requestAnimationFrame(resolve));
function fixture() {
  const owner = document.createElement('div'); owner.dataset.testid = 'travel-details-scroll';
  const section = document.createElement('section'); section.dataset.sectionKey = 'comments';
  const title = document.createElement('h2'); title.textContent = 'Comments (1)';
  title.getBoundingClientRect = () => ({ top: 80, left: 0, width: 140, height: 36, bottom: 116, right: 140, x: 0, y: 80, toJSON: () => ({}) });
  section.append(title); owner.append(section); document.body.append(owner);
  return { owner, title };
}
afterEach(() => { document.body.innerHTML = ''; });

it('focuses real section heading without scrolling or adding a Tab stop', async () => {
  const { title } = fixture();
  const focus = jest.spyOn(title, 'focus');
  const cancel = focusQuickJumpTarget('comments');
  await tick();
  expect(focus).toHaveBeenCalledWith({ preventScroll: true });
  expect(title.tabIndex).toBe(-1);
  expect(document.activeElement).toBe(title);
  cancel?.();
});

it('does not steal focus after another user interaction before the deferred heading mounts', async () => {
  const { title } = fixture();
  const cancel = focusQuickJumpTarget('comments');
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab' }));
  await tick();
  expect(document.activeElement).not.toBe(title);
  cancel?.();
});
