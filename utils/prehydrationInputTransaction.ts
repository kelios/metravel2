/** One document hydration transaction, keyed by its initial app root and route.
 * The detached source input may survive one Suspense replacement, but cannot
 * survive navigation to another committed route or be adopted twice.
 */
type StaticInput = Element & { value?: unknown }
type Transaction = { root: ParentNode; route: string; inputs: Map<string, StaticInput> }

const MAX_CAPTURED_INPUTS = 8
const normalizePath = (path: string) => path.replace(/\/+$/, '') || '/'
let pending: Transaction | null = null

/** The bootstrap owns this boundary. It is not started by a lazy SPA visit. */
export function beginPrehydrationInputTransaction(root: ParentNode, route: string): void {
  discardPrehydrationInputTransaction()
  pending = { root, route: normalizePath(route), inputs: new Map() }
}

export function initializeDocumentPrehydrationInputTransaction(): void {
  discardPrehydrationInputTransaction()
  if (typeof document === 'undefined' || typeof window === 'undefined') return
  const flag = (globalThis as typeof globalThis & { __EXPO_ROUTER_HYDRATE__?: boolean }).__EXPO_ROUTER_HYDRATE__
  const root = document.getElementById('root')
  // The only current adopter is the assistant composer. Do not retain a
  // document root on unrelated routes or start a transaction for a later SPA
  // field; take the actual static node at bootstrap, before lazy rendering.
  const input = root?.querySelector('[data-testid="assistant-input"]') as StaticInput | null | undefined
  if (flag !== true || normalizePath(window.location.pathname) !== '/assistant' || !root || !input || typeof input.value !== 'string') return
  beginPrehydrationInputTransaction(root, window.location.pathname)
  capturePrehydrationInput('assistant-input')
}

export function discardPrehydrationInputTransaction(): void {
  pending?.inputs.clear()
  pending = null
}

/** Called only when the root router commits. A speculative render cannot
 * dispose the transaction that still belongs to the mounted static route. */
export function observePrehydrationRoute(route: string): void {
  if (pending && pending.route !== normalizePath(route)) discardPrehydrationInputTransaction()
}

export function capturePrehydrationInput(testID: string): void {
  if (!pending || !/^[a-zA-Z0-9_-]+$/.test(testID) ||
      pending.inputs.has(testID) || pending.inputs.size >= MAX_CAPTURED_INPUTS) return
  const input = pending.root.querySelector(`[data-testid="${testID}"]`) as StaticInput | null
  if (input && typeof input.value === 'string') pending.inputs.set(testID, input)
}

/** Reads the original node, including characters typed before its removal.
 * Dropping the last node closes the transaction rather than retaining DOM. */
export function consumePrehydrationInput(testID: string): string {
  const transaction = pending
  if (!transaction) return ''
  const input = transaction.inputs.get(testID)
  transaction.inputs.delete(testID)
  if (transaction.inputs.size === 0) discardPrehydrationInputTransaction()
  return typeof input?.value === 'string' ? input.value : ''
}
