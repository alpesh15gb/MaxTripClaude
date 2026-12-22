/** A small map whose entries run out, with a cap on how many (and optionally how many bytes) it keeps. */
export class TtlMap<V> {
  private m = new Map<string, { v: V; at: number; size: number }>();
  private bytes = 0;
  constructor(private ttl: number, private cap = 5000, private maxBytes = Infinity) {}
  get(k: string) {
    const e = this.m.get(k);
    if (!e) return undefined;
    if (Date.now() - e.at > this.ttl) {
      this.drop(k);
      return undefined;
    }
    return e.v;
  }
  set(k: string, v: V) {
    this.drop(k);
    const size = this.maxBytes === Infinity ? 0 : k.length + JSON.stringify(v).length;
    this.m.set(k, { v, at: Date.now(), size });
    this.bytes += size;
    // Entries are in the order they were stored, so the first ones are the oldest: expired ones go, then
    // whatever is over the caps.
    for (const [key, e] of this.m) {
      if (this.m.size <= this.cap && this.bytes <= this.maxBytes && Date.now() - e.at <= this.ttl) break;
      this.drop(key);
    }
  }
  get size() {
    return this.m.size;
  }
  private drop(k: string) {
    const e = this.m.get(k);
    if (!e) return;
    this.m.delete(k);
    this.bytes -= e.size;
  }
}
