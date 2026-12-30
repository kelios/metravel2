// api/parsers/apiResponseParser.ts
// A3: Shared API response parsing utilities
// Provides type-safe parsing helpers for API DTO normalization.

/**
 * Parse a paginated API response into a normalized shape.
 * Handles common backend formats: { data: T[] }, { results: T[] }, { items: T[] }, T[]
 */
export interface PaginatedResult<T> {
    items: T[];
    total: number;
}

/**
 * Extract HTTP status from an unknown error object.
 * Works with ApiError, fetch errors, and plain objects with `.status`.
 */
export { parseHttpStatus as getErrorStatus } from '@/utils/transportErrors';
