import { useCallback, useEffect, useRef, useSyncExternalStore } from 'react';
import { focusManager } from '@tanstack/react-query';
import { createMessagePollingController, type MessagePoll } from './messagePollingController';

const subscribeFocus = (listener: () => void) => focusManager.subscribe(listener);
const isFocused = () => focusManager.isFocused();

export function useMessagePolling(
    enabled: boolean,
    poll: MessagePoll,
    baseDelay: number,
    maxDelay: number,
) {
    const foreground = useSyncExternalStore(subscribeFocus, isFocused, isFocused);
    const active = enabled && foreground;
    const pausedPoll = useRef<typeof poll | null>(null);
    const restart = useRef<(() => void) | null>(null);

    useEffect(() => {
        if (!active) {
            pausedPoll.current = poll;
            return;
        }
        const controller = createMessagePollingController(poll, baseDelay, maxDelay);
        restart.current = controller.restart;
        controller.start(pausedPoll.current === poll);
        pausedPoll.current = null;
        return () => {
            restart.current = null;
            controller.stop();
        };
    }, [active, poll, baseDelay, maxDelay]);

    return useCallback(() => restart.current?.(), []);
}
