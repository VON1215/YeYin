import { moveItemAt } from './VoiceManagement';

// Ordered data source for the voice list. It mirrors ListSource and adds the
// move notification required by LazyForEach.onMove (long-press drag sorting).
export class VoiceListSource<T> implements IDataSource {
  private items: T[] = [];
  // ArkUI onDataChange requires a different key for a changed row; keep
  // business identity and ordering independent from this local render revision.
  private revisions: Map<string, number> = new Map<string, number>();
  private revision: number = 0;
  renderKey(id: string): string { return id + ':' + (this.revisions.get(id) || 0); }
  private listeners: DataChangeListener[] = [];

  totalCount(): number {
    return this.items.length;
  }

  getData(index: number): T {
    return this.items[index];
  }

  registerDataChangeListener(listener: DataChangeListener): void {
    if (this.listeners.indexOf(listener) < 0) {
      this.listeners.push(listener);
    }
  }

  unregisterDataChangeListener(listener: DataChangeListener): void {
    const index = this.listeners.indexOf(listener);
    if (index >= 0) {
      this.listeners.splice(index, 1);
    }
  }

  // A native Toggle can optimistically animate to a rejected state without
  // changing our business value. Replace only that row's render identity.
  invalidate(id: string, key: (item:T)=>string): void {
    const index=this.items.findIndex((item:T):boolean=>key(item)===id);
    if(index<0)return;
    this.revisions.set(id, ++this.revision);
    this.listeners.forEach((listener:DataChangeListener):void=>listener.onDataChange(index));
  }

  replace(items: T[]): void {
    this.items = items;
    this.listeners.forEach((listener: DataChangeListener): void => listener.onDataReloaded());
  }

  reconcile(items: T[], key: (item: T) => string, equal: (old: T, next: T) => boolean): void {
    // First presentation is one bounded LazyForEach dataset notification. No
    // existing rendered row needs an incremental event when the source is empty.
    if (!this.items.length) { if (items.length) { this.replace(items); } return; }
    const nextKeys = new Set<string>(items.map(key));
    for (let index = this.items.length - 1; index >= 0; index--) {
      if (nextKeys.has(key(this.items[index]))) { continue; }
      this.revisions.delete(key(this.items[index]));
      this.items.splice(index, 1);
      this.listeners.forEach((listener: DataChangeListener): void => listener.onDataDelete(index));
    }
    for (let index = 0; index < items.length; index++) {
      const item = items[index];
      const id = key(item);
      const previous = this.items.findIndex((candidate: T): boolean => key(candidate) === id);
      if (previous < 0) {
        this.revisions.set(id, ++this.revision);
        this.items.splice(index, 0, item);
        this.listeners.forEach((listener: DataChangeListener): void => listener.onDataAdd(index));
        continue;
      }
      if (previous !== index) { this.move(previous, index); }
      if (!equal(this.items[index], item)) {
        this.revisions.set(id, ++this.revision);
        this.items[index] = item;
        this.listeners.forEach((listener: DataChangeListener): void => listener.onDataChange(index));
      }
    }
  }

  move(from: number, to: number): void {
    const moved = moveItemAt(this.items, from, to);
    if (from === to || from < 0 || to < 0 || from >= this.items.length || to >= this.items.length) {
      return;
    }
    this.items = moved;
    this.listeners.forEach((listener: DataChangeListener): void => listener.onDataMove(from, to));
  }
}
