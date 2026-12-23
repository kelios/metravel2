/** Bounded memo storage for deterministic derived values; no shared singleton,
 * authorization state, storage IO, network responses or time-based freshness.
 * Consumers own key and value policy. FIFO hits do not alter insertion order.
 */
export class BoundedValueCache<K, V> {
  private readonly entries = new Map<K, V>()
  constructor(private readonly capacity: number, private readonly policy: 'fifo' | 'lru', private readonly evictionBatch = 1) {
    if (!Number.isSafeInteger(capacity) || capacity < 1 ||
        !Number.isSafeInteger(evictionBatch) || evictionBatch < 1 || evictionBatch > capacity) {
      throw new RangeError('Invalid bounded cache limits')
    }
  }
  get size(): number { return this.entries.size }
  has(key: K): boolean { return this.entries.has(key) }
  get(key: K): V | undefined {
    if (!this.entries.has(key)) return undefined
    const value = this.entries.get(key) as V
    if (this.policy === 'lru') { this.entries.delete(key); this.entries.set(key, value) }
    return value
  }
  set(key: K, value: V): void {
    if (this.entries.has(key)) {
      if (this.policy === 'lru') this.entries.delete(key)
      this.entries.set(key, value)
      return
    }
    if (this.entries.size >= this.capacity) {
      const oldest = this.entries.keys()
      for (let count = 0; count < this.evictionBatch; count++) {
        const entry = oldest.next()
        if (entry.done) break
        this.entries.delete(entry.value)
      }
    }
    this.entries.set(key, value)
  }
}
