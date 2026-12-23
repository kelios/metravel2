import { toFiniteCoordinate } from '@/utils/webViewBridge';
import type { QuestPointRole } from '@/utils/questCountModel';
import { translate as i18nT } from '@/i18n';
import { hasQuestOptionalTitleMarker } from '@/utils/questOptionalTitleMarker';

export type QuestStepPoint = {
    lat: number;
    lng: number;
    title?: string;
    pointRole?: QuestPointRole;
};

export type GroupedQuestPoint = {
    lat: number;
    lng: number;
    indexes: number[];
    titles: string[];
    /** Leaflet offset: earlier quest points stay visible above later nearby points. */
    zIndexOffset: number;
};

const QUEST_MARKER_Z_INDEX_BASE = 10_000;
const QUEST_MARKER_Z_INDEX_STEP = 100;

export const ACTIVE_QUEST_MARKER_Z_INDEX_OFFSET = 20_000;

export function getQuestMarkerZIndexOffset(pointNumbers: readonly number[]): number {
    const firstPointNumber = pointNumbers.reduce(
        (first, value) => Number.isFinite(value) ? Math.min(first, value) : first,
        Number.POSITIVE_INFINITY,
    );
    if (!Number.isFinite(firstPointNumber)) return QUEST_MARKER_Z_INDEX_BASE;
    return QUEST_MARKER_Z_INDEX_BASE - Math.max(0, firstPointNumber) * QUEST_MARKER_Z_INDEX_STEP;
}

export function normalizeQuestStepPoints(steps: readonly QuestStepPoint[]): QuestStepPoint[] {
    return steps.filter((step) => toFiniteCoordinate(step.lat, step.lng) !== null);
}

export function groupQuestStepPoints(
    points: readonly QuestStepPoint[],
    getFallbackTitle: (pointNumber: number) => string,
    getDisplayTitle?: (point: QuestStepPoint) => string | undefined,
): GroupedQuestPoint[] {
    const grouped = new Map<string, GroupedQuestPoint>();

    points.forEach((point, index) => {
        const pointNumber = index + 1;
        const key = `${point.lat.toFixed(6)},${point.lng.toFixed(6)}`;
        const title = getDisplayTitle?.(point) || point.title || getFallbackTitle(pointNumber);
        const existing = grouped.get(key);

        if (existing) {
            existing.indexes.push(pointNumber);
            existing.titles.push(title);
            return;
        }

        grouped.set(key, {
            lat: point.lat,
            lng: point.lng,
            indexes: [pointNumber],
            titles: [title],
            zIndexOffset: getQuestMarkerZIndexOffset([pointNumber]),
        });
    });

    return Array.from(grouped.values()).sort(
        (left, right) => Math.min(...left.indexes) - Math.min(...right.indexes),
    );
}

/** Spoken marker name only. An authored heading can already begin with its
 * identical position (`1. Name`); never change the displayed title or marker. */
export function formatQuestMarkerAccessibleName(group: Pick<GroupedQuestPoint, 'indexes' | 'titles'>): string {
    return group.indexes.map((number, index) => {
        const title = group.titles[index] ?? '';
        // Peel only an exact matching numbered prefix, not a different authored
        // number or a decimal (e.g. "1.5 km"). Whitespace after punctuation matters.
        const prefix = new RegExp(`^\\s*${number}[.)]\\s+`);
        let spokenTitle = title;
        while (prefix.test(spokenTitle)) spokenTitle = spokenTitle.replace(prefix, '');
        return spokenTitle.trim() ? `${number}. ${spokenTitle.trim()}` : String(number);
    }).join('; ');
}

export function formatQuestMapPointTitle(
    point: QuestStepPoint,
): string | undefined {
    if (!point.title) return undefined;
    const roleLabel = getQuestPointRoleAnnotation(point.title, point.pointRole);
    return roleLabel ? `${point.title} · ${roleLabel}` : point.title;
}

// Authored optional markers remain content authority. Suppress only their
// duplicate UI annotation; the phrase list for all content locales lives in
// `utils/questOptionalTitleMarker.js` (#5273).
export function getQuestPointRoleAnnotation(title: string, role?: QuestPointRole): string | null {
    if (!role) return null;
    if (role === 'optional' && hasQuestOptionalTitleMarker(title)) return null;
    return getQuestPointRoleLabel(role);
}

export function getQuestPointRoleLabel(role: QuestPointRole): string {
    switch (role) {
        case 'start':
            return i18nT('quests:components.quests.questWizardStepCard.pointRole.start');
        case 'required':
            return i18nT('quests:components.quests.questWizardStepCard.pointRole.required');
        case 'optional':
            return i18nT('quests:components.quests.questWizardStepCard.pointRole.optional');
        case 'final':
            return i18nT('quests:components.quests.questWizardStepCard.pointRole.final');
    }
}
