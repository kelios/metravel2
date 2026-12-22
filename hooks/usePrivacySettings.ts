import { readRetryTwice } from '@/utils/queryRetryPolicy';
import { useCallback, useMemo } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/context/AuthContext';
import { queryKeys } from '@/api/queryKeys';
import { useQueryOwner } from '@/hooks/useQueryOwner';
import { showToast } from '@/utils/toast';
import { captureSettingsOwnerScope, type SettingsOwnerScope } from '@/utils/settingsOwnerScope';
import {
    fetchPrivacySettings,
    updatePrivacySettings,
    type PrivacyContentType,
    type PrivacyAudience,
    type PrivacySettingsDto,
} from '@/api/privacy';
import { translate as i18nT } from '@/i18n'

/**
 * Управление настройками приватности (видимость × аудитории).
 * Неизвестные данные чтения не считаются сохранёнными настройками.
 * Legacy 404/501 fallback остаётся в API; update откатывает реальный снимок.
 */
export function usePrivacySettings() {
    const { isAuthenticated } = useAuth();
    const queryClient = useQueryClient();
    const owner = useQueryOwner();
    const queryKey = queryKeys.privacySettings(owner);

    const settingsQuery = useQuery<PrivacySettingsDto>({
        queryKey,
        queryFn: fetchPrivacySettings,
        enabled: isAuthenticated && owner !== null,
        staleTime: 5 * 60 * 1000,
        retry: readRetryTwice,
    });

    const updateMutation = useMutation({
        mutationFn: ({ payload, scope }: { payload: Partial<PrivacySettingsDto>; scope: SettingsOwnerScope }) =>
            updatePrivacySettings(payload, () => {
                scope.beforeFetch();
                if (!queryClient.getQueryData(queryKeys.privacySettings(scope.owner))) throw new Error('Privacy settings unavailable');
            }),
        onMutate: async ({ payload, scope }) => {
            scope.beforeFetch();
            const key = queryKeys.privacySettings(scope.owner);
            await queryClient.cancelQueries({ queryKey: key, exact: true });
            scope.beforeFetch();
            const previous = queryClient.getQueryData<PrivacySettingsDto>(key);
            // No optimistic snapshot (or write) if the confirmed data disappeared.
            if (!previous) throw new Error('Privacy settings unavailable');
            queryClient.setQueryData<PrivacySettingsDto>(key, { ...previous, ...payload });
            return { previous };
        },
        onError: (_err, { scope }, context) => {
            if (!scope.isCurrent()) return;
            const key = queryKeys.privacySettings(scope.owner);
            if (context?.previous && queryClient.getQueryData(key)) {
                queryClient.setQueryData(key, context.previous);
            }
            showToast({
                type: 'error',
                text1: i18nT('profile:hooks.usePrivacySettings.oshibka_572c75e2'),
                text2: i18nT('profile:hooks.usePrivacySettings.ne_udalos_sohranit_nastroyki_privatnosti_pop_6adb578d'),
            });
        },
        onSuccess: (data, { scope }) => {
            if (scope.isCurrent()) queryClient.setQueryData(queryKeys.privacySettings(scope.owner), data);
        },
    });

    const settings = isAuthenticated && owner !== null ? settingsQuery.data : undefined;

    const setAudience = useCallback(
        (contentType: PrivacyContentType, audience: PrivacyAudience) => {
            const current = queryClient.getQueryData<PrivacySettingsDto>(queryKey);
            if (!settings || !current || current[contentType] === audience) return;
            const scope = captureSettingsOwnerScope(owner);
            if (scope) updateMutation.mutate({ payload: { [contentType]: audience }, scope });
        },
        [settings, owner, queryClient, queryKey, updateMutation]
    );

    return useMemo(
        () => ({
            settings,
            isLoading: !isAuthenticated || owner === null || settingsQuery.isLoading,
            isError: settingsQuery.isError,
            isSaving: updateMutation.isPending,
            setAudience,
            refetch: settingsQuery.refetch,
        }),
        [settings, isAuthenticated, owner, settingsQuery.isLoading, settingsQuery.isError, settingsQuery.refetch, updateMutation.isPending, setAudience]
    );
}
