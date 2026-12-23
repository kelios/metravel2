import { createMessagePollingController } from '@/hooks/messagePollingController';

const deferred = () => {
    let resolve!: (changed: boolean) => void;
    const promise = new Promise<boolean>(done => { resolve = done; });
    return { promise, resolve };
};

describe('message polling controller', () => {
    beforeEach(() => jest.useFakeTimers());
    afterEach(() => jest.useRealTimers());

    it('advances unchanged/backoff, resets after change, and handles rejection', async () => {
        const poll = jest.fn().mockResolvedValueOnce(false).mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(true);
        const controller = createMessagePollingController(poll, 100, 400);
        controller.start(false);
        await jest.advanceTimersByTimeAsync(100);
        expect(poll).toHaveBeenCalledTimes(1);
        await jest.advanceTimersByTimeAsync(199);
        expect(poll).toHaveBeenCalledTimes(1);
        await jest.advanceTimersByTimeAsync(1);
        expect(poll).toHaveBeenCalledTimes(2);
        await jest.advanceTimersByTimeAsync(400);
        expect(poll).toHaveBeenCalledTimes(3);
        await jest.advanceTimersByTimeAsync(100);
        expect(poll).toHaveBeenCalledTimes(4);
        controller.stop();
        expect(jest.getTimerCount()).toBe(0);
    });

    it('aborts pending restart and ignores the old completion without making a second timer', async () => {
        const pending = deferred();
        const poll = jest.fn((_resuming: boolean, _signal: AbortSignal) => Promise.resolve(false))
            .mockReturnValueOnce(pending.promise);
        const controller = createMessagePollingController(poll, 100, 400);
        controller.start(false);
        await jest.advanceTimersByTimeAsync(100);
        const original = poll.mock.calls[0][1];
        controller.restart();
        expect(original.aborted).toBe(true);
        expect(jest.getTimerCount()).toBe(1);
        pending.resolve(true);
        await jest.advanceTimersByTimeAsync(100);
        expect(poll).toHaveBeenCalledTimes(2);
        expect(jest.getTimerCount()).toBe(1);
        controller.stop();
        expect(jest.getTimerCount()).toBe(0);
    });

    it('pauses, resumes immediately with one request, and stops without stale scheduling', async () => {
        const pending = deferred();
        const poll = jest.fn((_resuming: boolean, _signal: AbortSignal) => Promise.resolve(false))
            .mockReturnValueOnce(pending.promise);
        const controller = createMessagePollingController(poll, 100, 400);
        controller.start(false);
        await jest.advanceTimersByTimeAsync(100);
        controller.stop();
        expect(poll.mock.calls[0][1].aborted).toBe(true);
        expect(jest.getTimerCount()).toBe(0);
        controller.start(true);
        expect(poll.mock.calls[1][0]).toBe(true);
        pending.resolve(true);
        await jest.advanceTimersByTimeAsync(0);
        expect(jest.getTimerCount()).toBe(1);
        controller.stop();
        await jest.advanceTimersByTimeAsync(1000);
        expect(poll).toHaveBeenCalledTimes(2);
    });
});
