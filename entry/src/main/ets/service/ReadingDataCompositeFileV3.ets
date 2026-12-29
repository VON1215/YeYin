import { fileIo as fs } from '@kit.CoreFileKit';
import { util } from '@kit.ArkTS';
import { ReadingDataCompositeV3, ReadingDataCompositeDecodedV3, READING_DATA_COMPOSITE_MAX_BYTES,
  canonicalReadingDataCompositeV3, decodeReadingDataCompositeV3 } from '../model/ReadingDataCompositeV3';

/** Independent V3 selected-file codec. The old V2 file contract remains unchanged. */
export class ReadingDataCompositeFileV3 {
  static decode(raw: string): ReadingDataCompositeDecodedV3 { return decodeReadingDataCompositeV3(raw); }
  static encode(archive: ReadingDataCompositeV3): Uint8Array {
    const raw=canonicalReadingDataCompositeV3(archive);
    const bytes=new util.TextEncoder().encodeInto(raw);
    if (!bytes.byteLength || bytes.byteLength>READING_DATA_COMPOSITE_MAX_BYTES) { bytes.fill(0);throw new Error('Composite archive exceeds supported size'); }
    return bytes;
  }
  static async readFile(uri: string): Promise<ReadingDataCompositeDecodedV3> {
    return ReadingDataCompositeFileV3.decode(await ReadingDataCompositeFileV3.readRawFile(uri));
  }
  // Bounded selected-file I/O is shared by the local V4 wrapper; the V3
  // semantic codec used by network paths above remains unchanged.
  static async readRawFile(uri: string): Promise<string> {
    const file = await fs.open(uri, fs.OpenMode.READ_ONLY);
    let bytes = new Uint8Array(0);
    try {
      const before = await fs.stat(file.fd);
      if (!Number.isSafeInteger(before.size) || before.size <= 0 || before.size > READING_DATA_COMPOSITE_MAX_BYTES) {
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
      return util.TextDecoder.create('utf-8', { fatal: true }).decodeToString(bytes);
    } finally { bytes.fill(0); await fs.close(file); }
  }

  static async writeFile(uri: string, archive: ReadingDataCompositeV3): Promise<void> {
    // Validate and encode before opening/truncating the caller-selected file.
    await ReadingDataCompositeFileV3.writeRawBytes(uri,ReadingDataCompositeFileV3.encode(archive));
  }
  static async writeRawBytes(uri: string, bytes: Uint8Array): Promise<void> {
    if (!bytes.byteLength || bytes.byteLength>READING_DATA_COMPOSITE_MAX_BYTES) { bytes.fill(0);throw new Error('Composite archive exceeds supported size'); }
    let file: fs.File | undefined; let selectedEmpty = false; let complete = false;
    try {
      // DEFAULT DocumentViewPicker has already created the selected file and
      // grants temporary read/write, not arbitrary CREATE permission.
      file = await fs.open(uri, fs.OpenMode.READ_WRITE);
      if ((await fs.stat(file.fd)).size !== 0) { throw new Error('Choose a new empty backup file'); }
      selectedEmpty = true;
      let offset = 0;
      while (offset < bytes.byteLength) {
        const chunk = bytes.slice(offset, Math.min(bytes.byteLength, offset + 262144));
        try {
          // The cumulative file position remains explicit even when a native
          // filesystem returns a legal short write.
          const count = await fs.write(file.fd, chunk.buffer as ArrayBuffer,{offset:offset,length:chunk.byteLength});
          if (!Number.isInteger(count) || count <= 0 || count > chunk.byteLength) { throw new Error('Incomplete reading data archive write'); }
          offset += count;
        } finally { chunk.fill(0); }
      }
      if ((await fs.stat(file.fd)).size !== bytes.byteLength) { throw new Error('Incomplete reading data archive write'); }
      await fs.fsync(file.fd); complete = true;
    } finally {
      bytes.fill(0);
      if (file) {
        if(selectedEmpty&&!complete){try{await fs.truncate(file.fd,0);await fs.fsync(file.fd);}catch(_){}}
        await fs.close(file);
      }
    }
  }
}
