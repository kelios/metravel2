import * as FileSystem from 'expo-file-system/legacy';

function pathFor(key: string): string {
    if (!FileSystem.documentDirectory || !/^[a-z0-9:-]+$/.test(key)) {
        throw new Error('QUEST_LIST_STORAGE_UNAVAILABLE');
    }
    return `${FileSystem.documentDirectory}${encodeURIComponent(key)}.json`;
}

async function replace(key: string, value: string): Promise<void> {
    const destination = pathFor(key);
    const staging = `${destination}.tmp`;
    try {
        await FileSystem.writeAsStringAsync(staging, value);
        if (await FileSystem.readAsStringAsync(staging) !== value) {
            throw new Error('QUEST_LIST_STORAGE_INCOMPLETE');
        }
        // Android file:// move uses renameTo on the same filesystem. Never
        // unlink the last complete snapshot before the new one commits.
        await FileSystem.moveAsync({ from: staging, to: destination });
    } catch (error) {
        await FileSystem.deleteAsync(staging, { idempotent: true }).catch(() => undefined);
        throw error;
    }
}

// Catalog refreshes can overlap. A single queue also bounds staging space.
let pending = Promise.resolve();

export default {
    async getItem(key: string): Promise<string | null> {
        const path = pathFor(key);
        if (!(await FileSystem.getInfoAsync(path)).exists) return null;
        return FileSystem.readAsStringAsync(path);
    },

    setItem(key: string, value: string): Promise<void> {
        const next = pending.then(() => replace(key, value));
        pending = next.catch(() => undefined);
        return next;
    },
};
