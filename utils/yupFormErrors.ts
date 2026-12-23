/** Structural Yup adapter: no runtime yup dependency in the eager form chunk. */
export type YupFormErrors<T> = {
    fieldErrors: Partial<Record<keyof T, string>>;
    rootErrors: string[];
};

export function readYupFormErrors<T>(error: unknown): YupFormErrors<T> | null {
    if (!error || typeof error !== 'object') return null;
    const candidate = error as { name?: unknown; inner?: unknown; message?: unknown };
    if (candidate.name !== 'ValidationError' || !Array.isArray(candidate.inner)) return null;

    const fieldErrors: Partial<Record<keyof T, string>> = {};
    const rootErrors: string[] = [];
    for (const entry of candidate.inner) {
        if (!entry || typeof entry !== 'object') continue;
        const { path, message } = entry as { path?: unknown; message?: unknown };
        if (typeof message !== 'string') continue;
        if (typeof path === 'string' && path) {
            // Keep the first meaningful message and literal nested/array path
            // exactly as existing callers do; no lossy path flattening.
            const key = path as keyof T;
            if (!fieldErrors[key]) fieldErrors[key] = message;
        } else {
            rootErrors.push(message);
        }
    }
    if (candidate.inner.length === 0 && typeof candidate.message === 'string') {
        rootErrors.push(candidate.message);
    }
    return { fieldErrors, rootErrors };
}
