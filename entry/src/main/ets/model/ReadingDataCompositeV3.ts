import { ReadingDataArchive, READING_DATA_MAX_BYTES, readingDataUtf8Bytes, parseReadingDataArchive,
  mergeReadingDataArchives, migrateReadingBackupV1, migrateProgressSyncV1 } from './ReadingDataArchive';
import { ListeningDataV3Archive, parseListeningDataV3, mergeListeningDataV3 } from './ListeningDataV3';
import { SystemVoiceDataV3Archive, parseSystemVoiceDataV3, mergeSystemVoiceDataV3 } from './SystemVoiceDataV3';
import { TocDataV3Archive, parseTocDataV3, mergeTocDataV3 } from './ReadingDataTocV3';
import { ShelfSortDataV3Archive, parseShelfSortDataV3, mergeShelfSortDataV3 } from './ReadingDataShelfSortV3';

export const READING_DATA_COMPOSITE_VERSION: number = 3;
export const READING_DATA_COMPOSITE_MAX_BYTES: number = READING_DATA_MAX_BYTES;
export class ReadingDataCompositeV3 {
  format: string = 'yueting-reading-data';
  version: number = READING_DATA_COMPOSITE_VERSION;
  reading: ReadingDataArchive = new ReadingDataArchive();
  // Omitted is not empty, deleted, reset or implicit authorization.
  listening?: ListeningDataV3Archive;
  systemVoices?: SystemVoiceDataV3Archive;
  toc?: TocDataV3Archive;
  shelfSort?: ShelfSortDataV3Archive;
}
export class ReadingDataCompositeDecodedV3 {
  archive: ReadingDataCompositeV3 = new ReadingDataCompositeV3();
  legacyVersion: number = 0;
}
class CompositeHeaderV3 {
  format: string = '';
  version: number = 0;
}
function invalidComposite(): Error { return new Error('Invalid or unsupported composite reading data archive'); }

/** Each section delegates to its independently validated schema. Unknown
 * sections are rejected, not silently discarded or accepted unchecked. */
export function parseReadingDataCompositeV3(raw: string): ReadingDataCompositeV3 {
  if (!raw || readingDataUtf8Bytes(raw,READING_DATA_COMPOSITE_MAX_BYTES)===0) { throw invalidComposite(); }
  let row: ReadingDataCompositeV3;
  try { row=JSON.parse(raw) as ReadingDataCompositeV3; } catch (_) { throw invalidComposite(); }
  if (!row || typeof row !== 'object' || Array.isArray(row)) { throw invalidComposite(); }
  const keys=Object.keys(row);
  if (!keys.includes('format') || !keys.includes('version') || !keys.includes('reading') ||
      keys.some((key:string):boolean=>key!=='format'&&key!=='version'&&key!=='reading'&&key!=='listening'&&key!=='systemVoices'&&key!=='toc'&&key!=='shelfSort') ||
      row.format!=='yueting-reading-data'||row.version!==READING_DATA_COMPOSITE_VERSION) { throw invalidComposite(); }
  const out=new ReadingDataCompositeV3();
  out.reading=parseReadingDataArchive(JSON.stringify(row.reading));
  if (keys.includes('listening')) {
    out.listening=parseListeningDataV3(JSON.stringify(row.listening));
  }
  if (keys.includes('systemVoices')) { out.systemVoices=parseSystemVoiceDataV3(JSON.stringify(row.systemVoices)); }
  if (keys.includes('toc')) { out.toc=parseTocDataV3(JSON.stringify(row.toc)); }
  if (keys.includes('shelfSort')) { out.shelfSort=parseShelfSortDataV3(JSON.stringify(row.shelfSort)); }
  readingDataUtf8Bytes(JSON.stringify(out),READING_DATA_COMPOSITE_MAX_BYTES);
  return out;
}
export function canonicalReadingDataCompositeV3(archive: ReadingDataCompositeV3): string {
  return JSON.stringify(parseReadingDataCompositeV3(JSON.stringify(archive)));
}
export function mergeReadingDataCompositeV3(local: ReadingDataCompositeV3,remote: ReadingDataCompositeV3): ReadingDataCompositeV3 {
  const a=parseReadingDataCompositeV3(JSON.stringify(local));const b=parseReadingDataCompositeV3(JSON.stringify(remote));
  const out=new ReadingDataCompositeV3(); out.reading=mergeReadingDataArchives(a.reading,b.reading);
  if (a.listening && b.listening) { out.listening=mergeListeningDataV3(a.listening,b.listening); }
  else if (a.listening || b.listening) { out.listening=a.listening||b.listening; }
  if (a.systemVoices && b.systemVoices) { out.systemVoices=mergeSystemVoiceDataV3(a.systemVoices,b.systemVoices); }
  else if (a.systemVoices || b.systemVoices) { out.systemVoices=a.systemVoices||b.systemVoices; }
  if (a.toc && b.toc) { out.toc=mergeTocDataV3(a.toc,b.toc); }
  else if (a.toc || b.toc) { out.toc=a.toc||b.toc; }
  if (a.shelfSort && b.shelfSort) { out.shelfSort=mergeShelfSortDataV3(a.shelfSort,b.shelfSort); }
  else if (a.shelfSort || b.shelfSort) { out.shelfSort=a.shelfSort||b.shelfSort; }
  return parseReadingDataCompositeV3(JSON.stringify(out));
}
/** Local imports recognize only supported historical formats. Network V3
 * resource parsing must use parseReadingDataCompositeV3 instead (no migration
 * of a foreign legacy resource at the v3 destination). */
export function decodeReadingDataCompositeV3(raw: string): ReadingDataCompositeDecodedV3 {
  if (!raw || readingDataUtf8Bytes(raw,READING_DATA_COMPOSITE_MAX_BYTES)===0) { throw invalidComposite(); }
  let header: CompositeHeaderV3;
  try { header=JSON.parse(raw) as CompositeHeaderV3; } catch (_) { throw invalidComposite(); }
  if (!header || typeof header!=='object' || Array.isArray(header)) { throw invalidComposite(); }
  const out=new ReadingDataCompositeDecodedV3();
  if (header.format==='yueting-reading-data' && header.version===READING_DATA_COMPOSITE_VERSION) {
    out.archive=parseReadingDataCompositeV3(raw); return out;
  }
  if (header.format==='yueting-reading-data' && header.version===2) { out.archive.reading=parseReadingDataArchive(raw);out.legacyVersion=2; }
  else if (header.format==='yueting-reading-backup' && header.version===1) { out.archive.reading=migrateReadingBackupV1(raw);out.legacyVersion=1; }
  else if (header.format==='yueting-reading-progress-sync' && header.version===1) { out.archive.reading=migrateProgressSyncV1(raw);out.legacyVersion=1; }
  else { throw invalidComposite(); }
  out.archive=parseReadingDataCompositeV3(JSON.stringify(out.archive));return out;
}
