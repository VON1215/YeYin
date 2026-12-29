import { fileIo as fs } from '@kit.CoreFileKit';
import { util } from '@kit.ArkTS';
import { ReadingDataArchive, canonicalReadingDataArchive, parseReadingDataArchive,
  migrateReadingBackupV1, migrateProgressSyncV1 } from '../model/ReadingDataArchive';

export const READING_DATA_FILE_MAX_BYTES: number = 32 * 1024 * 1024;
class ReadingDataHeader {
  format: string = '';
  version: number = 0;
}
export class ReadingDataDecoded {
  archive: ReadingDataArchive = new ReadingDataArchive();
  legacyKind: 'none' | 'backup' | 'progress' = 'none';
}

/** Local user-selected file codec shared with WebDAV. This class does not
 * inspect Library, preferences, book sources, credentials or network state.
 * Every input passes the exact portable schema before it can be applied. */
export class ReadingDataArchiveFile {
  static decode(raw: string): ReadingDataDecoded {
    if (!raw || raw.length > READING_DATA_FILE_MAX_BYTES) { throw new Error('Invalid reading data archive size'); }
    const bytes = new util.TextEncoder().encodeInto(raw);
    try {
      if (bytes.byteLength > READING_DATA_FILE_MAX_BYTES) { throw new Error('Invalid reading data archive size'); }
      const header = JSON.parse(raw) as ReadingDataHeader;
      const result = new ReadingDataDecoded();
      if (header && header.format === 'yueting-reading-data' && header.version === 2) {
        result.archive = parseReadingDataArchive(raw);
      } else if (header && header.format === 'yueting-reading-backup' && header.version === 1) {
        result.archive = migrateReadingBackupV1(raw); result.legacyKind = 'backup';
      } else if (header && header.format === 'yueting-reading-progress-sync' && header.version === 1) {
        result.archive = migrateProgressSyncV1(raw); result.legacyKind = 'progress';
      } else { throw new Error('Unsupported reading data archive'); }
      return result;
    } finally { bytes.fill(0); }
  }

  static encode(archive: ReadingDataArchive): Uint8Array {
    const raw = canonicalReadingDataArchive(archive);
    const bytes = new util.TextEncoder().encodeInto(raw);
    if (!bytes.byteLength || bytes.byteLength > READING_DATA_FILE_MAX_BYTES) {
      bytes.fill(0); throw new Error('Reading data archive exceeds supported size');
    }
    return bytes;
  }

  static async readFile(uri: string): Promise<ReadingDataDecoded> {
    const file = await fs.open(uri, fs.OpenMode.READ_ONLY);
    let bytes = new Uint8Array(0);
    try {
      const before = await fs.stat(file.fd);
      if (!Number.isSafeInteger(before.size) || before.size <= 0 || before.size > READING_DATA_FILE_MAX_BYTES) {
        throw new Error('Invalid reading data archive size');
      }
      bytes = new Uint8Array(before.size);
      let offset = 0;
      while (offset < bytes.length) {
        const chunk = new ArrayBuffer(Math.min(262144, bytes.length - offset));
        const count = await fs.read(file.fd, chunk);
        const view = new Uint8Array(chunk);
        try {
          if (!Number.isInteger(count) || count <= 0 || count > view.byteLength) { throw new Error('Incomplete reading data archive'); }
          bytes.set(view.subarray(0, count), offset); offset += count;
        } finally { view.fill(0); }
      }
      const after = await fs.stat(file.fd);
      if (before.size !== after.size || before.mtime !== after.mtime) { throw new Error('Reading data archive changed during read'); }
      return ReadingDataArchiveFile.decode(util.TextDecoder.create('utf-8', { fatal: true }).decodeToString(bytes));
    } finally { bytes.fill(0); await fs.close(file); }
  }

  static async writeFile(uri: string, archive: ReadingDataArchive): Promise<void> {
    // Validate and encode before opening/truncating the caller-selected file.
    const bytes = ReadingDataArchiveFile.encode(archive);
    let file: fs.File | undefined;
    try {
      file = await fs.open(uri, fs.OpenMode.CREATE | fs.OpenMode.WRITE_ONLY | fs.OpenMode.TRUNC);
      let offset = 0;
      while (offset < bytes.byteLength) {
        const chunk = bytes.slice(offset, Math.min(bytes.byteLength, offset + 262144));
        try {
          const count = await fs.write(file.fd, chunk.buffer as ArrayBuffer);
          if (count !== chunk.byteLength) { throw new Error('Incomplete reading data archive write'); }
          offset += count;
        } finally { chunk.fill(0); }
      }
      await fs.fsync(file.fd);
    } finally { bytes.fill(0); if (file) { await fs.close(file); } }
  }
}
