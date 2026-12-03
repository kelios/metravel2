export const LEGACY_ARTICLE_JSON_LD_MARKER: string;

export function buildLegacyArticleJsonLd(input: {
  headline: string;
  description: string;
  canonical?: string | null;
  image?: string | null;
}): Record<string, unknown>;
