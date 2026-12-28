/** @jest-environment node */
import { runInNewContext } from 'node:vm';

jest.mock('../../e2e/prod-probe/prodProbe', () => ({}));
const { install, passed } = require('../../e2e/prod-probe/articleHydration');
const path = '/travels/zabroshennye-usadby-i-zamki-belarusi-38-mest';
const id = 'footer-item-home';
const tap = { id, path, early: true, at: 1 };
const stats = {
  pending: 0, wrapped: 1, sheets: 0, sheetOpen: false, taps: [tap], errors: [],
  clicks: [{ id, path, trusted: true }, { id, path, trusted: false }],
  moves: [{ at: 2, path: '/search' }], path: '/search',
};
const report = { target: 'search', phase: 'early', stats, errors: [], articleSSR: true, markerUnchanged: true };

it('captures React #418 once and delegates to the original recoverable handler once', () => {
  const root = { onRecoverableError: jest.fn(), current: {} };
  const window: {
    addEventListener: jest.Mock;
    __REACT_DEVTOOLS_GLOBAL_HOOK__?: { onCommitFiberRoot(id: number, container: typeof root): void };
    __probe?: { errors: unknown[] };
  } = { addEventListener: jest.fn() };
  const original = root.onRecoverableError;
  runInNewContext('(' + install.toString() + ')()', {
    window, history: {}, location: { pathname: path }, sessionStorage: { setItem: jest.fn() },
    performance: { now: () => 1 }, document: { getElementById: () => ({ __reactContainer$test: { stateNode: root } }) },
  });
  const hook = window.__REACT_DEVTOOLS_GLOBAL_HOOK__;
  if (!hook) throw new Error('React commit hook was not installed');
  hook.onCommitFiberRoot(1, root);
  hook.onCommitFiberRoot(1, root);
  const error = new Error('Minified React error #418');
  const info = { componentStack: 'at Article' };
  root.onRecoverableError(error, info);
  expect(original).toHaveBeenCalledTimes(1);
  expect(original).toHaveBeenCalledWith(error, info);
  expect(window.__probe?.errors).toEqual([{ at: 1, path, code: '#418', stack: 'at Article', pending: 0 }]);
});

it('requires a real SSR article, the observed tap phase, one action, stable build and no errors', () => {
  expect(passed(report)).toBe(true);
  for (const delta of [
    { articleSSR: false }, { markerUnchanged: false }, { cap: 1 }, { errors: ['#418'] }, { phase: 'late' },
    { stats: null }, { stats: { ...stats, errors: [{ code: '#418' }] } }, { stats: { ...stats, wrapped: 0 } },
    { stats: { ...stats, pending: 1 } }, { stats: { ...stats, moves: [...stats.moves, ...stats.moves] } },
    { stats: { ...stats, clicks: stats.clicks.slice(0, 1) } }, { stats: { ...stats, path: '/more' } },
  ]) expect(passed({ ...report, ...delta })).toBe(false);
});

it('distinguishes a direct late sheet opening from a /more navigation or duplicate action', () => {
  const more = { ...tap, id: 'footer-item-more', early: false };
  const action = { ...stats, taps: [more], clicks: [{ ...more, trusted: true }], moves: [], sheets: 1, sheetOpen: true, path };
  const check = (delta: object) => passed({ ...report, target: 'more', phase: 'late', stats: { ...action, ...delta } });
  const route = { path: '/more', moves: [{ at: 2, path: '/more' }] };
  expect(check({})).toBe(true);
  expect(check({ sheets: 2 })).toBe(false);
  expect(check(route)).toBe(false);
  expect(check({ ...route, sheets: 0, sheetOpen: false })).toBe(true);
});
