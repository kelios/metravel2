export type AuthorCollectionOperationKind = 'refresh' | 'nextPage' | 'delete';
export type AuthorCollectionScope = Readonly<{
  scope: string;
  query: object;
  generation: number;
}>;
export type AuthorCollectionOperation = AuthorCollectionScope & Readonly<{
  kind: AuthorCollectionOperationKind;
  operation: symbol;
  sequence: number;
}>;

/** Invalidation is logical, not an assertion that an already dispatched write was canceled. */
export class AuthorCollectionOperationScope {
  private scope = '';
  private query: object | undefined;
  private generation = 0;
  private sequence = 0;
  private readonly pending = new Map<AuthorCollectionOperationKind, AuthorCollectionOperation>();

  observe(scope: string, query: object | undefined) {
    if (this.scope === scope && this.query === query) return;
    this.scope = scope;
    this.query = query;
    this.generation += 1;
    this.pending.clear();
  }

  capture(scope: string, query: object | undefined): AuthorCollectionScope | null {
    if (!query || this.scope !== scope || this.query !== query) return null;
    return { scope, query, generation: this.generation };
  }

  accepts(snapshot: AuthorCollectionScope): boolean {
    return snapshot.scope === this.scope && snapshot.query === this.query && snapshot.generation === this.generation;
  }

  get(kind: AuthorCollectionOperationKind): AuthorCollectionOperation | undefined {
    return this.pending.get(kind);
  }

  begin(kind: AuthorCollectionOperationKind, snapshot: AuthorCollectionScope): AuthorCollectionOperation | null {
    if (!this.accepts(snapshot) || this.pending.has(kind)) return null;
    const token = { ...snapshot, kind, operation: Symbol(kind), sequence: ++this.sequence };
    this.pending.set(kind, token);
    return token;
  }

  acceptsOperation(token: AuthorCollectionOperation, latestOnly = false): boolean {
    return this.accepts(token) && this.pending.get(token.kind) === token &&
      (!latestOnly || token.sequence === this.sequence);
  }

  finish(token: AuthorCollectionOperation) {
    if (this.pending.get(token.kind) === token) this.pending.delete(token.kind);
  }
}
