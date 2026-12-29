// Native already uses its own section navigation and accessibility focus path.
export function focusQuickJumpTarget(_key: string, _activationKey?: 'Enter' | ' ', _initiatingOrigin?: unknown, _atDocumentFallback?: unknown): (() => void) | undefined { return undefined; }

export function captureArticleAtFallbackActivation(_origin: unknown): undefined { return undefined }
export function hasArticleAtFallbackFocus(_origin: unknown): boolean { return false }
