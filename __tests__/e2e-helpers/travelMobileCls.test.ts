import type { Page } from '@playwright/test';
import { observeTravelMobileWheel } from '../../e2e/helpers/travelMobileCls';

jest.mock('@playwright/test', () => ({}));
jest.mock('../../e2e/helpers/navigation', () => ({}));
jest.mock('../../scripts/serve-web-build', () => ({}));

it('observes a full 300 ms after the single wheel even when dispatch takes longer than the window', async () => {
  let now = 0;
  let dispatched = 0;
  const clock = jest.spyOn(performance, 'now').mockImplementation(() => now);
  const mouse = {
    move: jest.fn(async () => { now += 210; }),
    wheel: jest.fn(async () => { now += 130; dispatched = now; }),
  };
  const page = {
    mouse,
    evaluate: async (read: () => number) => read(),
    waitForFunction: async (ready: (since: number) => boolean, since: number) => {
      now = dispatched + 299;
      expect(ready(since)).toBe(false);
      now = dispatched + 300;
      expect(ready(since)).toBe(true);
    },
  };
  try {
    await observeTravelMobileWheel(page as unknown as Page, { x: 195, y: 540 });
    expect(mouse.move).toHaveBeenCalledWith(195, 540);
    expect(mouse.wheel).toHaveBeenCalledTimes(1);
    expect(mouse.wheel).toHaveBeenCalledWith(0, 600);
    expect(now - dispatched).toBe(300);
  } finally {
    clock.mockRestore();
  }
});
