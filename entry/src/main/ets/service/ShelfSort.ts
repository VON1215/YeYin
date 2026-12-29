export class ShelfSortEntry { id: string = ''; title: string = ''; folderUri: string = ''; lastRead: number = 0; importedOrder: number = 0; }
// Preserve locale collation for text runs, while comparing decimal runs by
// magnitude (never Number, which loses precision on long serials).
function decimalRun(value: string): boolean { return /^[0-9０-９]+$/.test(value); }
function decimalMagnitude(value: string): string {
  let digits = '';
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    digits += code >= 0xff10 && code <= 0xff19 ? String.fromCharCode(code - 0xff10 + 48) : value.charAt(i);
  }
  return digits.replace(/^0+/, '') || '0';
}
export function compareNaturalTitle(a: string, b: string, compareText: (a: string, b: string) => number): number {
  if (!/[0-9０-９]/.test(a) && !/[0-9０-９]/.test(b)) { return compareText(a, b); }
  const ar = a.match(/[0-9０-９]+|[^0-9０-９]+/g) || [];
  const br = b.match(/[0-9０-９]+|[^0-9０-９]+/g) || [];
  for (let i = 0; i < Math.min(ar.length, br.length); i++) {
    const ad = decimalRun(ar[i]); const bd = decimalRun(br[i]);
    if (ad && bd) {
      const av = decimalMagnitude(ar[i]); const bv = decimalMagnitude(br[i]);
      if (av.length !== bv.length) { return av.length < bv.length ? -1 : 1; }
      if (av !== bv) { return av < bv ? -1 : 1; }
    } else {
      // Compare all decimal runs to the same locale category when next to
      // text, avoiding inconsistent order between text and different numbers.
      const order = compareText(ad ? '0' : ar[i], bd ? '0' : br[i]);
      if (order !== 0) { return order; }
      if (ad !== bd) { return ad ? -1 : 1; }
    }
  }
  return ar.length - br.length;
}
export function shelfOrder(entries: ShelfSortEntry[], mode: string, compareTitle: (a: string, b: string) => number): string[] {
  return entries.slice().sort((a: ShelfSortEntry, b: ShelfSortEntry): number => {
    if (!!a.folderUri !== !!b.folderUri) { return a.folderUri ? 1 : -1; }
    if (mode === 'recent' && a.lastRead !== b.lastRead) { return b.lastRead - a.lastRead; }
    if (mode === 'imported') { const aOrder = a.importedOrder || 0; const bOrder = b.importedOrder || 0; if (aOrder !== bOrder) { return bOrder - aOrder; } }
    const title = mode === 'title' || mode === 'title-desc' ? compareNaturalTitle(a.title, b.title, compareTitle) : compareTitle(a.title, b.title); if (title) { return mode === 'title-desc' ? -title : title; }
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  }).map((item: ShelfSortEntry) => item.id);
}
export function shelfSortMode(value: string): string { return ['title', 'title-desc', 'recent', 'imported'].includes(value) ? value : 'title'; }
export function resolveImportOrder(previousOrder: number, highestOrder: number): number {
  if (previousOrder > 0) { return previousOrder; }
  const highest = highestOrder > 0 ? highestOrder : 0;
  return Math.floor(highest) + 1;
}

export class ShelfSortChoice {
  revision: number = 0;
  scope: string = '';
  mode: string = 'title';
  previous: string = 'title';
}
// Preferences/cover snapshots are asynchronous. Keep a user's newer selection
// visible until its own write settles instead of repainting an older snapshot.
export class ShelfSortChanges {
  private version: number = 0;
  private pending: Map<string, ShelfSortChoice> = new Map<string, ShelfSortChoice>();
  revision(): number { return this.version; }
  begin(scope: string, mode: string, previous: string): ShelfSortChoice {
    const choice = new ShelfSortChoice(); choice.revision = ++this.version; choice.scope = scope; choice.mode = shelfSortMode(mode); choice.previous = previous;
    this.pending.set(scope, choice); return choice;
  }
  isLatest(choice: ShelfSortChoice): boolean { return this.pending.get(choice.scope) === choice; }
  finish(choice: ShelfSortChoice): void { if (this.isLatest(choice)) { this.pending.delete(choice.scope); } }
  snapshotMode(scope: string, persisted: string, revision: number, current: string): string {
    if (revision !== this.version) { return current; }
    return this.pending.get(scope)?.mode || shelfSortMode(persisted);
  }
}

/** Persist each real/virtual folder independently; the empty scope is the root shelf. */
export function shelfSortScope(realRoot: string, groupId: string): string {
  return groupId ? 'group:' + groupId : realRoot;
}