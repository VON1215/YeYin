import { util, taskpool } from '@kit.ArkTS';
import { fileIo as fs } from '@kit.CoreFileKit';
import { ReadingDataFileKind, readingDataFileKind } from '../model/ReadingDataFileKind';
import { ReadingDataCompositeV3 } from '../model/ReadingDataCompositeV3';
import { UnresolvedAnnotationArchive } from '../model/UnresolvedAnnotations';
import { LocalReadingDataDecodedV4, decodeLocalReadingDataV4, encodeLocalReadingDataV4 } from '../model/LocalReadingDataV4';
import { ReadingDataCompositeFileV3 } from './ReadingDataCompositeFileV3';

@Concurrent
async function readLocalBackupWorker(uri: string): Promise<LocalReadingDataDecodedV4> {
  // File size/stability/fatal UTF-8 and full schema checks all stay inside the worker.
  return decodeLocalReadingDataV4(await ReadingDataCompositeFileV3.readRawFile(uri));
}

@Concurrent
async function writeLocalBackupWorker(uri:string,archive:ReadingDataCompositeV3,unresolved:UnresolvedAnnotationArchive):Promise<void>{
  const raw=encodeLocalReadingDataV4(archive,unresolved);
  await ReadingDataCompositeFileV3.writeRawBytes(uri,new util.TextEncoder().encodeInto(raw));
}

/** Used exclusively by the user-selected local backup entry point. */
export class LocalReadingDataFileV4 {
  /** Read only a bounded prefix of the user-selected URI, never infer from suffix. */
  static async detectFileKind(uri: string): Promise<ReadingDataFileKind> {
    const file = await fs.open(uri, fs.OpenMode.READ_ONLY);
    let bytes = new Uint8Array(0);
    try {
      const before = await fs.stat(file.fd);
      if (!Number.isSafeInteger(before.size) || before.size <= 0 || before.size > 128*1024*1024) { return 'invalid'; }
      bytes = new Uint8Array(Math.min(4096, before.size));
      let offset = 0;
      while (offset < bytes.length) {
        const chunk = new ArrayBuffer(bytes.length-offset);
        const view = new Uint8Array(chunk);
        try {
          const count = await fs.read(file.fd, chunk);
          if (!Number.isInteger(count) || count <= 0 || count > view.length) { throw new Error('Incomplete backup header'); }
          bytes.set(view.subarray(0,count),offset);offset+=count;
        } finally { view.fill(0); }
      }
      const after = await fs.stat(file.fd);
      if (before.size !== after.size || before.mtime !== after.mtime) { throw new Error('Backup changed during header read'); }
      return readingDataFileKind(bytes);
    } finally { bytes.fill(0); await fs.close(file); }
  }
  static async readFile(uri: string): Promise<LocalReadingDataDecodedV4> {
    return await taskpool.execute(new taskpool.Task(readLocalBackupWorker,uri)) as LocalReadingDataDecodedV4;
  }
  static async writeFile(uri: string, archive: ReadingDataCompositeV3, unresolved: UnresolvedAnnotationArchive): Promise<void> {
    await taskpool.execute(new taskpool.Task(writeLocalBackupWorker,uri,archive,unresolved));
  }
}
