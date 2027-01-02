import { useCallback, useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';
import { ApiError } from '@/api/clientErrors';
import type { DownloadResponse } from '@/api/clientTypes';
import { isExpectedOwnerMismatch } from '@/api/expectedOwnerRequest';
import {
    downloadDataExport,
    fetchLatestDataExport,
    requestDataExport,
    type DataExportArchive,
} from '@/api/privacy';
import { useCommittedSettingsOwnerScope } from '@/hooks/useCommittedSettingsOwnerScope';
import { useQueryOwner } from '@/hooks/useQueryOwner';
import { translate as i18nT } from '@/i18n';
import type { SettingsOwnerScope } from '@/utils/settingsOwnerScope';
import { showToast } from '@/utils/toast';

export type DataExportOperation = 'reading' | 'requesting' | 'downloading';

export type DataExportView = {
    /** `undefined` — сервер ещё не ответил, `null` — запросов не было. */
    archive: DataExportArchive | null | undefined;
    operation: DataExportOperation | null;
    readFailed: boolean;
    /** Итог озвучивается только после действия человека, а не при открытии экрана. */
    acted: boolean;
};

type Slot = {
    lease: ReturnType<typeof useCommittedSettingsOwnerScope>;
    scope: SettingsOwnerScope;
    abort: AbortController;
    run: number;
    view: DataExportView;
};

const INITIAL_VIEW: DataExportView = { archive: undefined, operation: 'reading', readFailed: false, acted: false };
const ARCHIVE_FILE_NAME = 'metravel-data-export.json';

const failureDetails = (error: unknown): string =>
    error instanceof ApiError && error.status === 0
        ? error.message
        : i18nT('profile:hooks.useDataExport.tryAgain');

const showFailure = (text1: string, error?: unknown) =>
    showToast({ type: 'error', text1, text2: failureDetails(error) });

/** Сохранение грузится по нажатию: в стартовый граф оно не входит. */
const saveArchive = async (response: DownloadResponse, isCurrent: () => boolean): Promise<boolean> => {
    const filename = response.filename || ARCHIVE_FILE_NAME;
    if (Platform.OS === 'web') {
        const { downloadBlobOnWeb } = await import('@/utils/downloadUrlOnWeb');
        return isCurrent() && downloadBlobOnWeb(response.blob, filename);
    }
    const { shareRouteFile } = await import('@/utils/routeExport/shareRouteFile');
    return shareRouteFile({
        filename,
        fallbackName: ARCHIVE_FILE_NAME,
        mimeType: response.contentType || 'application/json',
        text: '',
        bytes: response.bytes,
        dialogTitle: i18nT('profile:hooks.useDataExport.saveDialogTitle'),
        isPrivate: true,
    }, isCurrent);
};

/**
 * Последний архив данных владельца: чтение состояния, явный запрос нового и
 * повторное скачивание (#4705). Метаданные личные, поэтому общего кэша нет —
 * они живут в экране и исчезают вместе с сессией, которая их прочитала.
 */
export function useDataExport() {
    const owner = useQueryOwner();
    const lease = useCommittedSettingsOwnerScope(owner, 'data-export');
    const active = useRef<Slot | null>(null);
    const [snapshot, setSnapshot] = useState<{ slot: Slot; view: DataExportView } | null>(null);

    const isCurrent = useCallback(
        (slot: Slot) => active.current === slot && !slot.abort.signal.aborted && slot.scope.isCurrent(),
        [],
    );
    const publish = useCallback((slot: Slot, patch: Partial<DataExportView>) => {
        if (!isCurrent(slot)) return;
        slot.view = { ...slot.view, ...patch };
        setSnapshot({ slot, view: slot.view });
    }, [isCurrent]);

    /** Новая операция вытесняет прежнюю: её поздний ответ состояние не меняет. */
    const begin = useCallback((slot: Slot, operation: DataExportOperation, patch: Partial<DataExportView> = {}) => {
        const run = ++slot.run;
        publish(slot, { ...patch, operation });
        return () => isCurrent(slot) && slot.run === run;
    }, [isCurrent, publish]);

    /** Сервер ответил, что сессия уже другая: данные прежней убираем без тоста, повтор остаётся. */
    const retiredByServer = useCallback((slot: Slot, error: unknown) => {
        if (!isExpectedOwnerMismatch(error)) return false;
        publish(slot, { archive: undefined, readFailed: true, operation: null });
        return true;
    }, [publish]);

    const read = useCallback(async (slot: Slot, patch: Partial<DataExportView> = {}) => {
        const isLatest = begin(slot, 'reading', patch);
        try {
            const archive = await fetchLatestDataExport(slot.scope, slot.abort.signal);
            if (isLatest()) publish(slot, { archive, readFailed: false, operation: null });
        } catch (error) {
            if (!isLatest() || retiredByServer(slot, error)) return;
            const known = slot.view.archive !== undefined;
            publish(slot, { readFailed: !known, operation: null });
            if (known) showFailure(i18nT('profile:hooks.useDataExport.refreshFailed'), error);
        }
    }, [begin, publish, retiredByServer]);

    const save = useCallback(async (slot: Slot, exportId: string) => {
        const isLatest = begin(slot, 'downloading', { acted: true });
        const failed = (error?: unknown) => {
            publish(slot, { operation: null });
            showFailure(i18nT('profile:hooks.useDataExport.downloadFailed'), error);
        };
        try {
            const response = await downloadDataExport(slot.scope, slot.abort.signal, exportId);
            const saved = isLatest() && await saveArchive(response, () => isCurrent(slot));
            if (!isLatest()) return;
            if (!saved) return failed();
            publish(slot, { operation: null });
            // На телефоне итог виден в системном окне «Поделиться».
            if (Platform.OS === 'web') {
                showToast({ type: 'success', text1: i18nT('profile:hooks.useDataExport.downloaded') });
            }
        } catch (error) {
            if (!isLatest() || retiredByServer(slot, error)) return;
            if (!(error instanceof ApiError && error.status === 404)) return failed(error);
            // Срок мог выйти, пока экран был открыт: новое состояние знает сервер.
            try {
                const archive = await fetchLatestDataExport(slot.scope, slot.abort.signal);
                if (!isLatest()) return;
                publish(slot, { archive, operation: null });
                if (archive?.status === 'ready') failed();
            } catch (readError) {
                if (isLatest() && !retiredByServer(slot, readError)) failed(readError);
            }
        }
    }, [begin, isCurrent, publish, retiredByServer]);

    const request = useCallback(async (slot: Slot) => {
        const previous = slot.view.archive;
        const isLatest = begin(slot, 'requesting', { acted: true });
        const failed = (error: unknown) => {
            publish(slot, { operation: null, readFailed: slot.view.archive === undefined });
            showFailure(i18nT('profile:hooks.useDataExport.requestFailed'), error);
        };
        let archive: DataExportArchive | null;
        try {
            archive = await requestDataExport(slot.scope, slot.abort.signal);
            if (!isLatest()) return;
        } catch (error) {
            if (!isLatest() || retiredByServer(slot, error)) return;
            if (error instanceof ApiError && error.status >= 400 && error.status < 500) return failed(error);
            // Ответ потерян, но архив мог собраться. POST не повторяем — он создал
            // бы ещё один, — а спрашиваем сервер, появился ли новый.
            try {
                archive = await fetchLatestDataExport(slot.scope, slot.abort.signal);
                if (!isLatest()) return;
                publish(slot, { archive });
            } catch (readError) {
                if (isLatest() && !retiredByServer(slot, readError)) failed(error);
                return;
            }
            const isNew = previous !== undefined && archive !== null && archive.requestedAt !== previous?.requestedAt;
            if (!isNew) return failed(error);
        }
        publish(slot, { archive, readFailed: false });
        if (archive?.status === 'ready') return save(slot, archive.exportId);
        publish(slot, { operation: null });
        showToast({
            type: 'success',
            text1: i18nT('profile:hooks.useDataExport.pendingTitle'),
            text2: i18nT('profile:hooks.useDataExport.pendingText'),
        });
    }, [begin, publish, retiredByServer, save]);

    useEffect(() => {
        const scope = lease.getScope();
        if (!scope) return;
        const slot: Slot = { lease, scope, abort: new AbortController(), run: 0, view: INITIAL_VIEW };
        active.current = slot;
        void read(slot);
        return () => {
            if (active.current === slot) active.current = null;
            slot.abort.abort();
        };
    }, [lease, read]);

    useEffect(() => {
        if (Platform.OS === 'web') return;
        void (async () => {
            const { clearPrivateShares } = await import('@/utils/routeExport/shareRouteFile');
            await clearPrivateShares('expired');
        })().catch(() => undefined);
    }, []);

    const visible = snapshot?.slot.lease === lease && isCurrent(snapshot.slot) ? snapshot : null;
    const view = visible?.view ?? INITIAL_VIEW;

    /** Слот, в котором можно начать действие: скачивание и сборка не прерываются. */
    const idleSlot = () => {
        const slot = active.current;
        if (!slot || !isCurrent(slot)) return null;
        return slot.view.operation === 'requesting' || slot.view.operation === 'downloading' ? null : slot;
    };

    return {
        ...view,
        isAvailable: visible !== null,
        refresh: () => {
            const slot = idleSlot();
            if (slot && slot.view.operation === null) void read(slot, { acted: true });
        },
        requestArchive: () => {
            const slot = idleSlot();
            if (slot) void request(slot);
        },
        downloadArchive: () => {
            const slot = idleSlot();
            if (slot?.view.archive?.status === 'ready') void save(slot, slot.view.archive.exportId);
        },
    };
}
