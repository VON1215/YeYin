import { fileIo as fs } from '@kit.CoreFileKit';
import { util } from '@kit.ArkTS';
import { ReadingPage, TXT_PAGE_CACHE_MAX_BYTES, restoreTxtPageGeometry } from './Pagination';

class TxtCacheFile {
  path: string = '';
  size: number = 0;
  modified: number = 0;
}

/** App-private, disposable TXT pagination geometry. Never persist book text. */
export class TxtPaginationStore {
  private static readonly directoryName: string = 'txt-reader-geometry-v1';
  private static readonly maxFiles: number = 16;
  private static readonly maxTotalBytes: number = 16 * 1024 * 1024;
  private static queue: Promise<void> = Promise.resolve();

  private static path(root: string, id: string, chapter: number): string {
    if (!root || !/^[a-f0-9]{64}$/.test(id) || !Number.isSafeInteger(chapter) || chapter < 0 || chapter > 99999999) { return ''; }
    return root + '/' + TxtPaginationStore.directoryName + '/' + id + '-' + chapter + '.json';
  }
  static async read(root: string, id: string, chapter: number, key: string, paragraphs: string[],
    available: number, spacing: number, heading: number, decoration: number): Promise<ReadingPage[] | null> {
    const path = TxtPaginationStore.path(root, id, chapter); if (!path) { return null; }
    try {
      const directory = fs.lstatSync(root + '/' + TxtPaginationStore.directoryName);
      if (!directory.isDirectory() || directory.isSymbolicLink()) { return null; }
      const info = fs.lstatSync(path);
      if (!info.isFile() || info.isSymbolicLink() || info.size <= 0 || info.size > TXT_PAGE_CACHE_MAX_BYTES) { return null; }
      const file = await fs.open(path, fs.OpenMode.READ_ONLY | fs.OpenMode.NOFOLLOW);
      let raw = '';
      try {
        const size = (await fs.stat(file.fd)).size;
        if (size !== info.size || size > TXT_PAGE_CACHE_MAX_BYTES) { return null; }
        const bytes = new Uint8Array(size); let offset = 0;
        while (offset < size) {
          const buffer = new ArrayBuffer(size - offset);
          const n = await fs.read(file.fd, buffer); if (n <= 0) { return null; }
          bytes.set(new Uint8Array(buffer, 0, n), offset); offset += n;
        }
        raw = util.TextDecoder.create('utf-8', { fatal: true }).decodeToString(bytes);
      } finally { await fs.close(file); }
      const restored = restoreTxtPageGeometry(raw, key, paragraphs, available, spacing, heading, decoration);
      if (restored) { try { fs.utimes(path, Date.now()); } catch (_) {} }
      return restored;
    } catch (_) { return null; }
  }
  static async write(root: string, id: string, chapter: number, raw: string): Promise<void> {
    const path = TxtPaginationStore.path(root, id, chapter); if (!path || !raw || raw.length > TXT_PAGE_CACHE_MAX_BYTES) { return; }
    const pending = TxtPaginationStore.queue.catch(() => {}).then(async (): Promise<void> => {
      const dir = root + '/' + TxtPaginationStore.directoryName;
      const staging = path + '.pending';
      try {
        const data = new util.TextEncoder().encodeInto(raw); if (data.byteLength > TXT_PAGE_CACHE_MAX_BYTES) { return; }
        let exists = false; try { exists = fs.accessSync(dir); } catch (_) {}
        if (!exists) { fs.mkdirSync(dir, true); }
        const directory = fs.lstatSync(dir); if (!directory.isDirectory() || directory.isSymbolicLink()) { return; }
        // Remove only this derived staging file, never a user book/config file.
        try { fs.unlinkSync(staging); } catch (_) {}
        const file = await fs.open(staging, fs.OpenMode.CREATE | fs.OpenMode.WRITE_ONLY | fs.OpenMode.TRUNC | fs.OpenMode.NOFOLLOW);
        try {
          if (await fs.write(file.fd, data.buffer) !== data.byteLength) { return; }
        } finally { await fs.close(file); }
        fs.renameSync(staging, path);
        TxtPaginationStore.prune(dir);
      } catch (_) { /* Cache failures must never interrupt reading. */ }
      finally { try { fs.unlinkSync(staging); } catch (_) {} }
    });
    TxtPaginationStore.queue = pending; await pending;
  }
  private static prune(dir: string): void {
    const files: TxtCacheFile[] = []; let bytes = 0;
    for (const entry of fs.listFileSync(dir, { recursion: false, listNum: 256 })) {
      const name = entry.replace(/^\//, '');
      if (!/^[a-f0-9]{64}-[0-9]{1,8}\.json(?:\.pending)?$/.test(name)) { continue; }
      const path = dir + '/' + name;
      try {
        const st = fs.lstatSync(path); if (!st.isFile() || st.isSymbolicLink()) { continue; }
        if (name.endsWith('.pending')) { fs.unlinkSync(path); continue; }
        const item = new TxtCacheFile(); item.path = path; item.size = st.size; item.modified = st.mtime;
        files.push(item); bytes += item.size;
      } catch (_) {}
    }
    files.sort((a: TxtCacheFile, b: TxtCacheFile): number => a.modified - b.modified);
    let count = files.length;
    for (const file of files) {
      if (count <= TxtPaginationStore.maxFiles && bytes <= TxtPaginationStore.maxTotalBytes) { break; }
      try { fs.unlinkSync(file.path); count--; bytes -= file.size; } catch (_) {}
    }
  }
}