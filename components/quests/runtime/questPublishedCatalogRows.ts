import type { ApiQuestMeta } from '@/api/quests';

/** Use the route publication for membership and place, with live progress and counters. */
export function reconcilePublishedQuestRows(published: ApiQuestMeta[], live: ApiQuestMeta[]): ApiQuestMeta[] {
    const liveById = new Map(live.map((quest) => [quest.quest_id, quest]));
    return published.map((quest) => {
        const current = liveById.get(quest.quest_id);
        if (!current) return quest;
        const { completions_count, first_completer, is_completed_by_me, personal_status_unavailable,
            rating_avg, rating_count, user_rating, views_count } = current;
        const verifiedRoute = 'verified_route' in current ? { verified_route: current.verified_route } : null;
        return { ...quest, completions_count, first_completer, is_completed_by_me, personal_status_unavailable,
            rating_avg, rating_count, user_rating, views_count, ...verifiedRoute };
    });
}
