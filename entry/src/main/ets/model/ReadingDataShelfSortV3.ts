import { ReadingDataRevision, validateReadingDataRevision, compareReadingDataRevision, readingDataUtf8Bytes } from './ReadingDataArchive';

export const SHELF_SORT_V3_MAX_RECORDS: number = 1000;
const SHELF_SORT_V3_MAX_BYTES: number = 512 * 1024;
export type ShelfSortDataV3Mode = 'title' | 'title-desc' | 'recent' | 'imported';
export class ShelfSortDataV3Record {
  groupId: string = ''; mode: ShelfSortDataV3Mode = 'title'; revision: ReadingDataRevision = new ReadingDataRevision();
}
export class ShelfSortDataV3Archive {
  format: string = 'yueting-shelf-sort-data'; version: number = 3; records: ShelfSortDataV3Record[] = [];
}
function invalidSortV3(): Error { return new Error('Invalid portable folder sort archive'); }
export function shelfSortDataV3Mode(value: string): ShelfSortDataV3Mode {
  if (value === 'title' || value === 'title-desc' || value === 'recent' || value === 'imported') { return value; }
  throw invalidSortV3();
}
export function parseShelfSortDataV3(raw: string): ShelfSortDataV3Archive {
  if (!raw || readingDataUtf8Bytes(raw,SHELF_SORT_V3_MAX_BYTES) === 0) { throw invalidSortV3(); }
  let value: ShelfSortDataV3Archive;
  try { value=JSON.parse(raw) as ShelfSortDataV3Archive; } catch (_) { throw invalidSortV3(); }
  if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).length !== 3 ||
      value.format !== 'yueting-shelf-sort-data' || value.version !== 3 || !Array.isArray(value.records) || value.records.length > SHELF_SORT_V3_MAX_RECORDS) { throw invalidSortV3(); }
  const out=new ShelfSortDataV3Archive(); const seen=new Set<string>();
  for(const row of value.records){
    if(!row || typeof row !== 'object' || Array.isArray(row) || Object.keys(row).length!==3 ||
      typeof row.groupId!=='string'|| !/^[A-Za-z0-9_-]{1,80}$/.test(row.groupId) || seen.has(row.groupId)){throw invalidSortV3();}
    const record=new ShelfSortDataV3Record();record.groupId=row.groupId;record.mode=shelfSortDataV3Mode(row.mode);record.revision=validateReadingDataRevision(row.revision);
    seen.add(record.groupId);out.records.push(record);
  }
  out.records.sort((a:ShelfSortDataV3Record,b:ShelfSortDataV3Record):number=>a.groupId<b.groupId?-1:a.groupId>b.groupId?1:0);
  readingDataUtf8Bytes(JSON.stringify(out),SHELF_SORT_V3_MAX_BYTES);return out;
}
export function canonicalShelfSortDataV3(archive: ShelfSortDataV3Archive): string { return JSON.stringify(parseShelfSortDataV3(JSON.stringify(archive))); }
export function mergeShelfSortDataV3(local: ShelfSortDataV3Archive,remote: ShelfSortDataV3Archive): ShelfSortDataV3Archive {
  const a=parseShelfSortDataV3(JSON.stringify(local)),b=parseShelfSortDataV3(JSON.stringify(remote));const map=new Map<string,ShelfSortDataV3Record>();
  for(const row of a.records){map.set(row.groupId,row);}
  for(const row of b.records){const existing=map.get(row.groupId);if(!existing){map.set(row.groupId,row);continue;}
    const order=compareReadingDataRevision(existing.revision,row.revision);
    if(order===0&&existing.mode!==row.mode){throw new Error('Folder sort conflict: explicit resolution required');}
    if(order<0){map.set(row.groupId,row);}
  }
  const out=new ShelfSortDataV3Archive();map.forEach((row:ShelfSortDataV3Record):void=>{out.records.push(row);});return parseShelfSortDataV3(JSON.stringify(out));
}
