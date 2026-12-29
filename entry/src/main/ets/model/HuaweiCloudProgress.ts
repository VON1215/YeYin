import { ProgressSyncArchive, ProgressSyncRecord, PROGRESS_SYNC_MAX_RECORDS,
  validateProgressSyncRecord, parseProgressSync, progressSyncRecordKey, progressSyncRecordChanged,
  mergeProgressRecord, mergeProgressSync } from './ProgressSync';

export const HUAWEI_PROGRESS_DB: string = 'yueting_progress.db';
export const HUAWEI_PROGRESS_TABLE: string = 'readingProgress';
// Cloud container yueting_progress / record type readingProgress:
// recordKey = String (dedup PK), payload = Encrypted String. No NOT NULL or AUTOINCREMENT.
export const HUAWEI_PROGRESS_SQL: string = 'CREATE TABLE IF NOT EXISTS readingProgress (recordKey TEXT PRIMARY KEY, payload TEXT)';
export class HuaweiProgressRow {
  recordKey: string = '';
  payload: string = '';
}
export class HuaweiProgressPlan {
  writes: HuaweiProgressRow[] = [];
  merged: ProgressSyncArchive = new ProgressSyncArchive();
}
function validKey(key: string): boolean { return /^[a-f0-9]{64}$/.test(key); }
function invalid(): Error { return new Error('Invalid Huawei progress data'); }
function readRow(row: HuaweiProgressRow): ProgressSyncRecord {
  if (!row || !validKey(row.recordKey) || typeof row.payload !== 'string' || !row.payload || row.payload.length > 1024) { throw invalid(); }
  return validateProgressSyncRecord(JSON.parse(row.payload) as ProgressSyncRecord);
}
/** The cloud stores one record per writer/book/parser, so different devices
 * cannot overwrite each other's newer anchor. Merge by content/parser on read. */
export function decodeHuaweiProgressRows(rows: HuaweiProgressRow[]): ProgressSyncArchive {
  if (rows.length > PROGRESS_SYNC_MAX_RECORDS) { throw invalid(); }
  const seen = new Set<string>();
  const byBook = new Map<string, ProgressSyncRecord>();
  for (const row of rows) {
    if (seen.has(row.recordKey)) { throw invalid(); }
    seen.add(row.recordKey);
    const record = readRow(row); const key = progressSyncRecordKey(record);
    const previous = byBook.get(key);
    byBook.set(key, previous ? mergeProgressRecord(previous, record) : record);
  }
  const archive = new ProgressSyncArchive();
  byBook.forEach((record: ProgressSyncRecord): void => { archive.records.push(record); });
  return parseProgressSync(JSON.stringify(archive));
}
/** Only publish local contributions. Do not copy remote-only or already equal
 * data into another writer's row. Never delete remote rows or sum durations. */
export function planHuaweiProgress(localInput: ProgressSyncArchive, remoteRows: HuaweiProgressRow[],
  ownKeys: string[]): HuaweiProgressPlan {
  const local = parseProgressSync(JSON.stringify(localInput));
  if (ownKeys.length !== local.records.length || ownKeys.some((key: string): boolean => !validKey(key)) ||
      new Set(ownKeys).size !== ownKeys.length) { throw invalid(); }
  const remote = decodeHuaweiProgressRows(remoteRows);
  const output = new HuaweiProgressPlan(); output.merged = mergeProgressSync(local, remote);
  const remoteByBook = new Map<string, ProgressSyncRecord>();
  for (const r of remote.records) { remoteByBook.set(progressSyncRecordKey(r), r); }
  const remoteByRow = new Map<string, ProgressSyncRecord>();
  for (const row of remoteRows) { remoteByRow.set(row.recordKey, readRow(row)); }
  let created = 0;
  for (let i = 0; i < local.records.length; i++) {
    const value = local.records[i]; const key = progressSyncRecordKey(value); const own = ownKeys[i];
    const ownPrevious = remoteByRow.get(own);
    if (ownPrevious && progressSyncRecordKey(ownPrevious) !== key) { throw invalid(); }
    const mergedRemote = remoteByBook.get(key);
    if (mergedRemote && !progressSyncRecordChanged(mergedRemote, mergeProgressRecord(mergedRemote, value))) { continue; }
    const next = ownPrevious ? mergeProgressRecord(ownPrevious, value) : value;
    if (ownPrevious && !progressSyncRecordChanged(ownPrevious, next)) { continue; }
    if (!ownPrevious && remoteRows.length + ++created > PROGRESS_SYNC_MAX_RECORDS) { throw invalid(); }
    const row = new HuaweiProgressRow();
    row.recordKey = own; row.payload = JSON.stringify(next); output.writes.push(row);
  }
  return output;
}
