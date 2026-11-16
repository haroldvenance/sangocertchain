/**
 * LRU bornée, sans dépendance. Utilisée pour `liveCache` dans verify.ts et
 * extensible à d'autres caches mémoire en Phase 5.
 *
 * Complexité : O(1) amorti par opération (Map réordonnée à chaque get/set).
 * Thread-safe dans un contexte Node.js mono-thread.
 */
export class LruCache<K, V> {
  private map = new Map<K, V>();
  constructor(private readonly max: number) {
    if (max < 1) throw new Error('LruCache: max doit être ≥ 1');
  }

  get(k: K): V | undefined {
    const v = this.map.get(k);
    if (v === undefined) return undefined;
    // Refresh : retire puis remet en fin de Map (ordre = LRU).
    this.map.delete(k);
    this.map.set(k, v);
    return v;
  }

  set(k: K, v: V): void {
    this.map.delete(k);
    this.map.set(k, v);
    while (this.map.size > this.max) {
      const oldest = this.map.keys().next().value;
      if (oldest === undefined) break;
      this.map.delete(oldest);
    }
  }

  delete(k: K): void { this.map.delete(k); }
  clear(): void { this.map.clear(); }
  get size(): number { return this.map.size; }

  /** Purge les entrées dont le prédicat retourne true. Utilisé pour le TTL. */
  prune(predicate: (v: V) => boolean): void {
    for (const [k, v] of this.map) {
      if (predicate(v)) this.map.delete(k);
    }
  }
}