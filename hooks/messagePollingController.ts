export type MessagePoll = (resuming: boolean, signal: AbortSignal) => Promise<boolean>;
type Timer = ReturnType<typeof setTimeout>;
interface PollClock {
    set: (callback: () => void, delay: number) => Timer;
    clear: (timer: Timer) => void;
}

/** One active timer/request slot. A cancelled transport may settle late, but cannot schedule. */
export function createMessagePollingController(
    poll: MessagePoll,
    baseDelay: number,
    maxDelay: number,
    clock: PollClock = {
        // Browser timers are WebIDL methods: calling a detached timer as
        // `clock.set(...)` supplies a foreign receiver and throws.
        set: (callback, delay) => setTimeout(callback, delay),
        clear: timer => clearTimeout(timer),
    },
) {
    let delay = baseDelay;
    let active = false;
    let timer: Timer | undefined;
    let request: AbortController | undefined;

    const cancelCurrent = () => {
        if (timer !== undefined) clock.clear(timer);
        timer = undefined;
        const previous = request;
        request = undefined;
        previous?.abort();
    };

    const schedule = () => {
        if (!active || timer !== undefined || request) return;
        timer = clock.set(() => {
            timer = undefined;
            void tick(false);
        }, delay);
    };

    const tick = async (resuming: boolean) => {
        if (!active || request) return;
        const controller = new AbortController();
        request = controller;
        let changed = false;
        try {
            changed = await poll(resuming, controller.signal);
        } catch {
            // A transient rejection uses the same unchanged/backoff path.
        }
        if (!active || request !== controller || controller.signal.aborted) return;
        request = undefined;
        delay = changed || resuming ? baseDelay : Math.min(delay * 2, maxDelay);
        schedule();
    };

    return {
        start(resuming: boolean) {
            if (active) return;
            active = true;
            delay = baseDelay;
            if (resuming) void tick(true);
            else schedule();
        },
        restart() {
            if (!active) return;
            cancelCurrent();
            delay = baseDelay;
            schedule();
        },
        stop() {
            active = false;
            cancelCurrent();
        },
    };
}
