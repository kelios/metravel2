export const SEO_TITLE_MAX_LENGTH: number;
export const SEO_TITLE_SUFFIX: string;

export function getStoredTravelSeoTitle(value: unknown): string | null;
export function buildSeoTitle(base?: string | null, maxLength?: number): string;
export function htmlToPlainText(html?: string | null): string;
export function stripToDescriptionText(html: string | null | undefined, fallback: string, maxLength?: number): string;
export function normalizeSeoLead(text?: string | null): string;
export function finishTruncatedSnippet(text?: string | null): string;
export function clampDescriptionForAttr(text?: string | null, maxEncoded?: number): string;
export function getStoredTravelSeoDescription(value: unknown): string | null;
