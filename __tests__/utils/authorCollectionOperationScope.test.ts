import { AuthorCollectionOperationScope } from '@/utils/authorCollectionOperationScope';

it('invalidates in-flight operations and confirmation snapshots across owner/profile and return to same query', () => {
  const controller = new AuthorCollectionOperationScope();
  const a = {};
  const b = {};
  controller.observe('ownerA/profile1', a);
  const old = controller.capture('ownerA/profile1', a)!;
  const refresh = controller.begin('refresh', old)!;
  expect(controller.begin('refresh', old)).toBeNull();
  controller.observe('ownerB/profile2', b);
  expect(controller.acceptsOperation(refresh)).toBe(false);
  controller.observe('ownerA/profile1', a);
  expect(controller.accepts(old)).toBe(false);
  const current = controller.capture('ownerA/profile1', a)!;
  const newRefresh = controller.begin('refresh', current)!;
  controller.finish(refresh);
  expect(controller.get('refresh')).toBe(newRefresh);
});

it('rejects removed/recreated query identity while retaining exact operation lifecycle', () => {
  const controller = new AuthorCollectionOperationScope();
  const first = {};
  controller.observe('A', first);
  const snapshot = controller.capture('A', first)!;
  const deletion = controller.begin('delete', snapshot)!;
  controller.observe('A', undefined);
  const replacement = {};
  controller.observe('A', replacement);
  expect(controller.capture('A', first)).toBeNull();
  expect(controller.acceptsOperation(deletion)).toBe(false);
  expect(controller.begin('delete', snapshot)).toBeNull();
});

it('later refresh suppresses stale pagination failure without canceling independent delete or refresh', () => {
  const controller = new AuthorCollectionOperationScope();
  const query = {};
  controller.observe('A', query);
  const snapshot = controller.capture('A', query)!;
  const page = controller.begin('nextPage', snapshot)!;
  expect(controller.acceptsOperation(page, true)).toBe(true);
  const deletion = controller.begin('delete', snapshot)!;
  const refresh = controller.begin('refresh', snapshot)!;
  expect(controller.acceptsOperation(page, true)).toBe(false);
  expect(controller.acceptsOperation(deletion)).toBe(true);
  expect(controller.acceptsOperation(refresh)).toBe(true);
  controller.finish(page);
  expect(controller.acceptsOperation(page)).toBe(false);
  expect(controller.get('refresh')).toBe(refresh);
});
