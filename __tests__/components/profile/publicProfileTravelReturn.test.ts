import { bindPublicProfileTravelReturn, restorePublicProfileTravelFocus } from '@/components/screens/profile/publicProfileTravelReturn';
import { observeRelatedTravelRoute } from '@/components/travel/details/relatedTravelReturn';

const from = '/user/1';
const to = '/travels/fixture';
function fixture() {
  const grid = document.createElement('div');
  const link = document.createElement('a'); link.href = to; link.textContent = 'Fixture';
  grid.append(link); document.body.append(grid);
  return { grid, link, unbind: bindPublicProfileTravelReturn(grid) };
}
const tick = () => new Promise(resolve => requestAnimationFrame(resolve));

afterEach(() => { document.body.innerHTML = ''; history.replaceState({}, '', '/'); });

it('restores keyboard origin on exact Back without changing scroll', async () => {
  history.replaceState({ other: 1 }, '', from);
  const { grid, link, unbind } = fixture();
  link.focus(); link.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  const state = history.state;
  expect(state.other).toBe(1);
  history.pushState({}, '', to); observeRelatedTravelRoute(to);
  link.blur(); history.replaceState(state, '', from); window.dispatchEvent(new PopStateEvent('popstate', { state }));
  const focus = jest.spyOn(link, 'focus');
  const cleanup = restorePublicProfileTravelFocus(grid);
  await tick();
  expect(focus).toHaveBeenCalledWith({ preventScroll: true });
  expect(document.activeElement).toBe(link);
  cleanup?.(); unbind();
});

it('does not restore a pointer activation or unrelated traversal', async () => {
  history.replaceState({}, '', from); const { grid, link, unbind } = fixture();
  link.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  link.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1, button: 0, cancelable: true }));
  const state = history.state;
  history.pushState({}, '', to); observeRelatedTravelRoute(to);
  history.replaceState(state, '', from); window.dispatchEvent(new PopStateEvent('popstate', { state }));
  expect(restorePublicProfileTravelFocus(grid)).toBeUndefined();
  unbind();
});
