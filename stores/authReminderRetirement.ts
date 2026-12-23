import { Platform } from 'react-native';
import type { StoreApi } from 'zustand';
import type { AuthStore } from '@/stores/authState';
import { getAuthTransitionRevision, isAuthTransitionBlocked } from '@/utils/authTransition';
import { cancelNativeQuestReminders } from '@/services/nativeLogoutPush';

/** Install once for the verified store. A masked transition is not logout. */
export function installAuthReminderRetirement(useAuthStore: Pick<StoreApi<AuthStore>, 'subscribe'>) {
    // A transient masked owner (including unknown native offline proof) is not
    // a logout. Retire global native reminders only for a settled owner change.
    let lastSettledReminderOwner: string | null | undefined;
    const retiredReminderOwners = new Set<string>();
    const RETIRED_REMINDER_OWNER_LIMIT = 64;
    let reminderCleanupRunning = false;
    let reminderCleanupEpoch = 0;
    let reminderSettlementRevision = 0;

    function drainRetiredReminderOwners() {
        if (reminderCleanupRunning || Platform.OS === 'web' || isAuthTransitionBlocked() || lastSettledReminderOwner === undefined) return;
        const owner = lastSettledReminderOwner;
        const retired = [...retiredReminderOwners].find(id => id !== owner);
        if (retired === undefined) return;
        const cleanupEpoch = reminderCleanupEpoch;
        const settlement = reminderSettlementRevision;
        const transition = getAuthTransitionRevision();
        const current = () => cleanupEpoch === reminderCleanupEpoch && settlement === reminderSettlementRevision
            && transition === getAuthTransitionRevision() && !isAuthTransitionBlocked()
            && lastSettledReminderOwner === owner && retiredReminderOwners.has(retired) && owner !== retired;
        reminderCleanupRunning = true;
        void cancelNativeQuestReminders(current, {
            retiredOwnerId: `user:${retired}`,
            includeLegacyOwnerless: owner === null,
        }).catch(() => undefined).finally(() => {
            if (cleanupEpoch !== reminderCleanupEpoch) return;
            // Only retire a completed attempt for that exact verified settlement.
            // If a publication intervened, the old owner remains queued until the
            // next proof; a currently returned owner must never be cancelled.
            if (current()) retiredReminderOwners.delete(retired);
            reminderCleanupRunning = false;
            drainRetiredReminderOwners();
        });
    }

    useAuthStore.subscribe(state => {
        if (!state.authReady || isAuthTransitionBlocked()) return;
        const owner = state.isAuthenticated ? state.userId : null;
        const previous = lastSettledReminderOwner;
        lastSettledReminderOwner = owner;
        if (owner !== previous) reminderSettlementRevision++;
        if (owner !== null) retiredReminderOwners.delete(owner);
        if (Platform.OS === 'web') return;
        if (previous != null && previous !== owner) {
            retiredReminderOwners.add(previous);
            // Keep a finite process-local queue (normal account switches only).
            // Prefer most recently retired owners if the exceptional cap is met.
            if (retiredReminderOwners.size > RETIRED_REMINDER_OWNER_LIMIT) {
                const oldest = retiredReminderOwners.values().next().value;
                if (oldest !== undefined) retiredReminderOwners.delete(oldest);
            }
        }
        drainRetiredReminderOwners();
    });
    return () => {
        lastSettledReminderOwner = undefined;
        retiredReminderOwners.clear();
        reminderCleanupEpoch++;
        reminderSettlementRevision++;
        reminderCleanupRunning = false;
    };
}
