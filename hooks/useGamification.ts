import { readRetryTwice } from '@/utils/queryRetryPolicy';
// hooks/useGamification.ts
// React Query хуки геймификации-2 (Sprint 10). Серверный стейт — только через
// React Query. Мутация выбора пути инвалидирует состояние персонажа и шлёт аналитику.

import { useEffect, useMemo } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import {
  chooseCharacterPath,
  fetchMyCharacter,
  fetchMyGamificationProgress,
  fetchMyPlaceFirstBadges,
  fetchUserCharacter,
  fetchUserGamificationProgress,
  fetchUserPlaceFirstBadges,
  mapCharacter,
  mapProgress,
  type CharacterState,
  type ChoosePathInput,
  type GamificationProgress,
  type PlaceFirstBadge,
} from '@/api/gamification';

import { queryKeys } from '@/api/queryKeys';
import { useQueryOwner } from '@/hooks/useQueryOwner';
import { useLocaleRevision } from '@/i18n/useLocaleRevision';
import { canUseAchievementQuery, scopedAchievementData, useAchievementOwnerScope, type AchievementOwnerScope } from '@/hooks/useAchievementOwnerScope';
import { trackPathChosen } from '@/utils/gamificationAnalytics';
import {
  useMyAchievements,
  useUserAchievements,
} from '@/hooks/useAchievementsApi';
import type { PublicAchievements } from '@/api/achievements';

const STALE_TIME = 5 * 60 * 1000;

const hasId = (userId: string | number | null | undefined): boolean =>
  userId != null && userId !== '';

// ── Бейджи первооткрывателя места ───────────────────────────────────────────

export function useMyPlaceFirstBadges(options: { enabled?: boolean } = {}) {
  const authority = useAchievementOwnerScope();
  const client = useQueryClient();
  const queryKey = authority.key(queryKeys.gamificationPlaceBadgesMe(authority.owner));
  const query = useQuery<PlaceFirstBadge[]>({
    queryKey,
    queryFn: ({ signal }) => authority.run(scope => fetchMyPlaceFirstBadges(scope), { signal }),
    enabled: authority.valid && !authority.denied && (options.enabled ?? true),
    staleTime: STALE_TIME,
    retry: readRetryTwice,
  });
  return { ...query, data: scopedAchievementData(authority, query), scopeId: authority.scopeId, isCurrentScope: () => canUseAchievementQuery(authority, client, queryKey),
    isError: authority.valid && (authority.denied || query.isError) };
}

export function useUserPlaceFirstBadges(userId: string | number | null | undefined) {
  return useQuery<PlaceFirstBadge[]>({
    queryKey: queryKeys.gamificationPlaceBadgesUser(userId),
    queryFn: () => fetchUserPlaceFirstBadges(userId as string | number),
    enabled: hasId(userId),
    staleTime: STALE_TIME,
    retry: readRetryTwice,
  });
}

// ── Линейки прогрессии / типы активности ────────────────────────────────────

export function useMyGamificationProgress() {
  const authority = useAchievementOwnerScope();
  const qc = useQueryClient();
  const ach = useMyAchievements();
  const embedded = useMemo(() => ach.data?.progressionDto == null ? undefined : mapProgress(ach.data.progressionDto), [ach.data?.progressionDto]);
  const queryKey = useMemo(() => authority.key(queryKeys.gamificationProgressMe(authority.owner)), [authority]);
  const query = useQuery<GamificationProgress>({
    queryKey,
    queryFn: ({ signal }) => authority.run(scope => fetchMyGamificationProgress(scope), { signal }),
    enabled: authority.valid && !authority.denied && ach.isSuccess && embedded == null,
    staleTime: STALE_TIME,
    retry: readRetryTwice,
  });
  useEffect(() => {
    if (embedded == null || !authority.usable() || qc.getQueryData(ach.queryKey) !== ach.data) return;
    if (qc.getQueryData(queryKey) == null) qc.setQueryData(queryKey, embedded, { updatedAt: ach.dataUpdatedAt });
  }, [ach.data, ach.dataUpdatedAt, ach.queryKey, authority, embedded, qc, queryKey]);
  const data = authority.usable() ? scopedAchievementData(authority, query) ?? embedded : undefined;
  return { ...query, data, isFetching: authority.valid && (query.isFetching || (!data && ach.isFetching)),
    isError: authority.valid && (authority.denied || query.isError && !data || ach.isError && !data) };
}

export function useUserGamificationProgress(
  userId: string | number | null | undefined,
) {
  const locale = useLocaleRevision();
  const viewer = useQueryOwner();
  const qc = useQueryClient();
  // Публичный /user/{id}/ теперь отдаёт progression_lines одним ответом — подписываемся
  // на него и сеемся из консолидированного payload'а, отдельный /progression-lines/
  // дёргаем только если поля в нём не оказалось (fallback).
  const { data: ach, isSuccess: achSuccess, isFetching: achFetching } =
    useUserAchievements(userId);
  const consolidatedHasProgression = ach?.progressionDto != null;
  const needsSeparateFetch = achSuccess && !consolidatedHasProgression;

  const query = useQuery<GamificationProgress>({
    queryKey: queryKeys.gamificationProgressUser(userId),
    queryFn: () => fetchUserGamificationProgress(userId as string | number),
    enabled: hasId(userId) && needsSeparateFetch,
    staleTime: STALE_TIME,
    retry: readRetryTwice,
    initialData: () => {
      const cached = qc.getQueryData<PublicAchievements>(
        queryKeys.achievementsUser(userId, viewer, locale),
      );
      if (cached?.progressionDto == null) return undefined;
      return mapProgress(cached.progressionDto);
    },
    initialDataUpdatedAt: () =>
      qc.getQueryState(queryKeys.achievementsUser(userId, viewer, locale))?.dataUpdatedAt ?? 0,
  });

  const isFetching = query.isFetching || (!query.data && achFetching);
  return { ...query, isFetching };
}

// ── Персонажи + выбор пути ──────────────────────────────────────────────────

export function useMyCharacter() {
  const authority = useAchievementOwnerScope();
  const qc = useQueryClient();
  const ach = useMyAchievements();
  const embedded = useMemo(() => ach.data?.characterDto == null ? undefined : mapCharacter(ach.data.characterDto), [ach.data?.characterDto]);
  const queryKey = useMemo(() => authority.key(queryKeys.gamificationCharacterMe(authority.owner)), [authority]);
  const query = useQuery<CharacterState>({
    queryKey,
    queryFn: ({ signal }) => authority.run(scope => fetchMyCharacter(scope), { signal }),
    enabled: authority.valid && !authority.denied && ach.isSuccess && embedded == null,
    staleTime: STALE_TIME,
    retry: readRetryTwice,
  });
  useEffect(() => {
    if (embedded == null || !authority.usable() || qc.getQueryData(ach.queryKey) !== ach.data) return;
    if (qc.getQueryData(queryKey) == null) qc.setQueryData(queryKey, embedded, { updatedAt: ach.dataUpdatedAt });
  }, [ach.data, ach.dataUpdatedAt, ach.queryKey, authority, embedded, qc, queryKey]);
  const data = authority.usable() ? scopedAchievementData(authority, query) ?? embedded : undefined;
  return { ...query, data, isFetching: authority.valid && (query.isFetching || (!data && ach.isFetching)),
    isError: authority.valid && (authority.denied || query.isError && !data || ach.isError && !data) };
}

export function useUserCharacter(userId: string | number | null | undefined) {
  const locale = useLocaleRevision();
  const viewer = useQueryOwner();
  const qc = useQueryClient();
  // Тот же паттерн, что и /me/: сеемся из консолидированного /user/{id}/ (character),
  // отдельный /character/ дёргаем только когда поля там нет.
  const { data: ach, isSuccess: achSuccess, isFetching: achFetching } =
    useUserAchievements(userId);
  const consolidatedHasCharacter = ach?.characterDto != null;
  const needsSeparateFetch = achSuccess && !consolidatedHasCharacter;

  const query = useQuery<CharacterState>({
    queryKey: queryKeys.gamificationCharacterUser(userId),
    queryFn: () => fetchUserCharacter(userId as string | number),
    enabled: hasId(userId) && needsSeparateFetch,
    staleTime: STALE_TIME,
    retry: readRetryTwice,
    initialData: () => {
      const cached = qc.getQueryData<PublicAchievements>(
        queryKeys.achievementsUser(userId, viewer, locale),
      );
      if (cached?.characterDto == null) return undefined;
      return mapCharacter(cached.characterDto);
    },
    initialDataUpdatedAt: () =>
      qc.getQueryState(queryKeys.achievementsUser(userId, viewer, locale))?.dataUpdatedAt ?? 0,
  });

  const isFetching = query.isFetching || (!query.data && achFetching);
  return { ...query, isFetching };
}

/** Мутация выбора пути: обновляет кэш персонажа и шлёт path_chosen. */
export function useChooseCharacterPath() {
  const qc = useQueryClient();
  const authority = useAchievementOwnerScope();
  // React Query may update a mounted mutation's options during a login; carry
  // the exact initiating authority in variables instead of reading a later owner.
  const mutation = useMutation<CharacterState, unknown, { input: ChoosePathInput; authority: AchievementOwnerScope }>({
    mutationFn: ({ input, authority: captured }) => captured.run(scope => chooseCharacterPath(input, scope)),
    onSuccess: (next, { input, authority: captured }) => {
      if (!captured.usable()) return;
      qc.setQueryData<CharacterState>(captured.key(queryKeys.gamificationCharacterMe(captured.owner)), next);
      trackPathChosen({ pathSlug: input.pathSlug, characterLevel: next.level });
    },
  });
  const currentMutation = authority.usable() && mutation.variables?.authority.scopeId === authority.scopeId;
  return { ...mutation, variables: currentMutation ? mutation.variables?.input : undefined,
    data: currentMutation ? mutation.data : undefined, error: currentMutation ? mutation.error : null,
    isSuccess: currentMutation && mutation.isSuccess, isError: currentMutation && mutation.isError,
    isIdle: !currentMutation || mutation.isIdle, status: currentMutation ? mutation.status : 'idle' as const,
    isPending: currentMutation && mutation.isPending,
    mutate: (input: ChoosePathInput) => mutation.mutate({ input, authority }),
    mutateAsync: (input: ChoosePathInput) => mutation.mutateAsync({ input, authority }) };
}

// ── Засев кэшей из консолидированного /achievements/me/ (#588) ────────────────

/**
 * Консолидированный `/achievements/me/` уже возвращает состояние персонажа и
 * линейки прогрессии. Этот хук засевает их в кэши gamification, как только
 * achievements-запрос резолвится, чтобы вкладка «Ваш путь» рендерилась сразу,
 * без двух отдельных медленных запросов `/character/me/` и `/progression/me/`.
 *
 * Вызывать на вкладке «Обзор», где `useMyAchievements` всё равно активен.
 */
export function useSeedGamificationFromAchievements(enabled = true): void {
  const authority = useAchievementOwnerScope();
  const qc = useQueryClient();
  const { data, dataUpdatedAt, queryKey } = useMyAchievements({ enabled });
  useEffect(() => {
    if (!data || !authority.usable() || qc.getQueryData(queryKey) !== data) return;
    const characterKey = authority.key(queryKeys.gamificationCharacterMe(authority.owner));
    const progressKey = authority.key(queryKeys.gamificationProgressMe(authority.owner));
    if (data.characterDto != null && qc.getQueryData(characterKey) == null) {
      qc.setQueryData(characterKey, mapCharacter(data.characterDto), { updatedAt: dataUpdatedAt });
    }
    if (data.progressionDto != null && qc.getQueryData(progressKey) == null) {
      qc.setQueryData(progressKey, mapProgress(data.progressionDto), { updatedAt: dataUpdatedAt });
    }
  }, [authority, data, dataUpdatedAt, qc, queryKey]);
}
