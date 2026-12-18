/**
 * #4036: editorial declaration of one verified public body, not a language
 * guess. The review API has no language or revision field; the SHA-256 is of
 * the exact UTF-8 body, which stays at the server. Missing browser crypto,
 * changed text and all other reviews keep normal language inheritance.
 */
export async function resolveQuestReviewAuthoredLocale(
  questId: string,
  id: number,
  createdAt: string | null,
  liked: string,
): Promise<'ru' | undefined> {
  if (
    questId !== 'krakow-black-ladies' || id !== 25 ||
    createdAt !== '2026-10-31T16:30:59.747663Z' || liked.length !== 305 ||
    !globalThis.crypto?.subtle || typeof TextEncoder === 'undefined'
  ) return undefined

  try {
    const digest = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(liked))
    const hex = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('')
    return hex === '998fb8f3eb180b1198d71bcdccb3ffa8ab2281e1ec4f00f1e64b21fe517cc5e2' ? 'ru' : undefined
  } catch {
    return undefined
  }
}
