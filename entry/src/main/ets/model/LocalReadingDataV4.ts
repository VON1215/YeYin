import { readingDataUtf8Bytes } from './ReadingDataArchive';
import { ReadingDataCompositeV3, READING_DATA_COMPOSITE_MAX_BYTES, parseReadingDataCompositeV3,
  canonicalReadingDataCompositeV3, decodeReadingDataCompositeV3 } from './ReadingDataCompositeV3';
import { UnresolvedAnnotationArchive, parseUnresolvedAnnotationArchive } from './UnresolvedAnnotations';

// V4 envelope includes unresolved legacy annotations. V3 decoding remains
// available for older backups; sending V4 requires its own explicit authorization.
export const LOCAL_READING_DATA_V4_FORMAT: string = 'yueting-local-reading-data';
export class LocalReadingDataV4 {
  format: string = LOCAL_READING_DATA_V4_FORMAT;
  version: number = 4;
  portable: ReadingDataCompositeV3 = new ReadingDataCompositeV3();
  unresolved: UnresolvedAnnotationArchive = new UnresolvedAnnotationArchive();
}
export class LocalReadingDataDecodedV4 {
  archive: ReadingDataCompositeV3 = new ReadingDataCompositeV3();
  legacyVersion: number = 0;
  unresolved?: UnresolvedAnnotationArchive;
}
class LocalHeader {
  format: string = '';
  version: number = 0;
}
function validObject(value: Object): boolean { return value !== null && typeof value === 'object' && !Array.isArray(value); }
function checkSize(raw: string): void {
  if (!raw || readingDataUtf8Bytes(raw,READING_DATA_COMPOSITE_MAX_BYTES)===0) { throw new Error('Invalid local reading data archive'); }
}

export function decodeLocalReadingDataV4(raw: string): LocalReadingDataDecodedV4 {
  checkSize(raw);
  let header: LocalHeader;
  try { header=JSON.parse(raw) as LocalHeader; } catch (_) { throw new Error('Invalid local reading data archive'); }
  if (!validObject(header)) { throw new Error('Invalid local reading data archive'); }
  const out=new LocalReadingDataDecodedV4();
  if (header.format==='yueting-unresolved-annotation-sidecar') {
    out.unresolved=parseUnresolvedAnnotationArchive(raw); return out;
  }
  if (header.format===LOCAL_READING_DATA_V4_FORMAT) {
    const row=header as LocalReadingDataV4;
    const keys=Object.keys(row);
    if (row.version!==4 || keys.length!==4 || !keys.includes('portable') || !keys.includes('unresolved') ||
        !keys.includes('format') || !keys.includes('version')) { throw new Error('Invalid local reading data archive'); }
    out.archive=parseReadingDataCompositeV3(JSON.stringify(row.portable));
    out.unresolved=parseUnresolvedAnnotationArchive(JSON.stringify(row.unresolved));
    return out;
  }
  const portable=decodeReadingDataCompositeV3(raw);out.archive=portable.archive;out.legacyVersion=portable.legacyVersion;return out;
}

export function encodeLocalReadingDataV4(archive: ReadingDataCompositeV3, unresolved: UnresolvedAnnotationArchive): string {
  const portable=canonicalReadingDataCompositeV3(archive);
  const checked=parseUnresolvedAnnotationArchive(JSON.stringify(unresolved));
  const out=new LocalReadingDataV4();out.portable=parseReadingDataCompositeV3(portable);out.unresolved=checked;
  const raw=JSON.stringify(out);checkSize(raw);return raw;
}
