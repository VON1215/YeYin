import { Library } from './Library';
import { ReadingRecord } from '../model/ReadingRecord';
import { shelfRevisionSame } from './ShelfRevision';

export class ReadingRecordsSnapshot {
  records: ReadingRecord[] = [];
  total: number = -1;
  accountGeneration: number = -1;
}

/** A single menu interaction owns this read-only visual seed. It is never
 * used for mutations or as the authoritative post-navigation read. */
export class ReadingRecordsWarm {
  private static generation: number = 0;
  private static claimed: boolean = false;
  private static snapshot?: ReadingRecordsSnapshot;
  static prepare(): void {
    ReadingRecordsWarm.clear();
    const generation = ReadingRecordsWarm.generation;
    ReadingRecordsWarm.read(generation).catch((): void => {});
  }
  private static async read(generation: number): Promise<void> {
    const current = (): boolean => generation === ReadingRecordsWarm.generation;
    const before = await Library.shelfStamp();
    if (!current()) { return; }
    const totalJob = Library.totalReadingMs().catch((): number => -1);
    const records = await Library.readingRecords(current);
    const total = await totalJob;
    if (!current()) { return; }
    const after = await Library.shelfStamp();
    if (!current() || !shelfRevisionSame(before, after) || !records.length || records.some((record: ReadingRecord): boolean => record.book.shelfChapterCount === undefined)) { return; }
    const snapshot = new ReadingRecordsSnapshot();
    snapshot.records = records; snapshot.total = total; snapshot.accountGeneration = after.accountGeneration;
    ReadingRecordsWarm.snapshot = snapshot;
  }
  static claim(): void { ReadingRecordsWarm.claimed = true; }
  static take(): ReadingRecordsSnapshot | undefined {
    const snapshot = ReadingRecordsWarm.claimed ? ReadingRecordsWarm.snapshot : undefined;
    ReadingRecordsWarm.clear();
    return snapshot && snapshot.accountGeneration === Library.readingRecordDisplayGeneration() ? snapshot : undefined;
  }
  static cancelUnclaimed(): void { if (!ReadingRecordsWarm.claimed) { ReadingRecordsWarm.clear(); } }
  static clear(): void { ReadingRecordsWarm.generation++; ReadingRecordsWarm.claimed = false; ReadingRecordsWarm.snapshot = undefined; }
}

/** Rows contain a compact display projection. Compare the complete projection
 * so a real count, title, source, order or anchor change is never suppressed. */
export function readingRecordSnapshotsEqual(left: ReadingRecord[], right: ReadingRecord[]): boolean {
  return left.length === right.length && left.every((record: ReadingRecord, index: number): boolean =>
    record.book.shelfChapterCount !== undefined && right[index].book.shelfChapterCount !== undefined &&
    JSON.stringify(record) === JSON.stringify(right[index]));
}
