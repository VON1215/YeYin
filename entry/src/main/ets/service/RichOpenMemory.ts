/** A process-only tiny LRU for sealed reader geometry. No user position,
 * annotation, private file contents on disk, or mutable navigation state. */
export class RichOpenRecord<T> {
  value: T;
  proof: string;
  paths: string[];
  cost: number;
  expires: number;
  constructor(value: T, proof: string, paths: string[], cost: number, expires: number) {
    this.value = value; this.proof = proof; this.paths = paths.slice(); this.cost = cost; this.expires = expires;
  }
}
export class RichOpenMemory<T> {
  private data: Map<string, RichOpenRecord<T>> = new Map();
  private bytes: number = 0;
  private pending: Set<string> = new Set();
  begin(key:string):boolean {
    if(!key || this.pending.has(key) || this.pending.size>=2){return false;}
    this.pending.add(key);return true;
  }
  finish(key:string):void {this.pending.delete(key);}
  private remove(key: string): void {
    const row = this.data.get(key); if (row) { this.bytes -= row.cost; this.data.delete(key); }
  }
  peek(key: string, now: number = Date.now()): RichOpenRecord<T> | undefined {
    const row = this.data.get(key); if (!row) { return undefined; }
    if (row.expires <= now) { this.remove(key); return undefined; }
    this.data.delete(key); this.data.set(key, row); return row;
  }
  reject(key: string, row: RichOpenRecord<T>): void { if (this.data.get(key) === row) { this.remove(key); } }
  remember(key: string, value: T, proof: string, paths: string[], cost: number, now: number = Date.now()): void {
    if (!key || !proof || !Number.isFinite(cost) || cost <= 0 || cost > 2 * 1024 * 1024 || paths.length > 32) { return; }
    this.remove(key);
    while (this.data.size >= 3 || this.bytes + cost > 4 * 1024 * 1024) {
      const oldest = this.data.keys().next(); if (oldest.done) { break; } this.remove(oldest.value);
    }
    this.data.set(key, new RichOpenRecord(value, proof, paths, cost, now + 5 * 60 * 1000)); this.bytes += cost;
  }
}
