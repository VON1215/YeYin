import { fileShare } from '@kit.CoreFileKit';
import { Book } from '../model/Books';
import { BookTasks } from './BookTasks';

const SOURCE_CANCELED: string = 'Reading data source validation canceled';

/** Read-only use of existing picker permissions. No grants, source discovery,
 * cache regeneration, or book index mutation occurs during archive preview. */
export class BookSourceAccess {
  private static check(guard: () => boolean): void {
    if (!guard()) { throw new Error(SOURCE_CANCELED); }
  }

  static async activate(uri: string): Promise<void> {
    try { await fileShare.activatePermission([{ uri: uri, operationMode: fileShare.OperationMode.READ_MODE }]); }
    catch (_) { /* May already be active; a subsequent real read proves access. */ }
  }

  static async fingerprintCurrent(book: Book, guard: () => boolean): Promise<boolean> {
    BookSourceAccess.check(guard);
    if (!book.uri || !book.fingerprint) { return false; }
    try {
      const actual = await BookTasks.info(book.uri);
      BookSourceAccess.check(guard);
      return actual === book.fingerprint;
    } catch (_) {
      BookSourceAccess.check(guard); return false;
    }
  }

  static async validationSource(book: Book, root: string, guard: () => boolean): Promise<Book | undefined> {
    BookSourceAccess.check(guard);
    if (!book.uri || !book.fingerprint || !/^[a-f0-9]{64}$/.test(book.id) ||
        (book.sourceRoot && root !== book.sourceRoot) || (book.uri.startsWith('/') && !root)) { return undefined; }
    try {
      if (root) { await BookSourceAccess.activate(root); BookSourceAccess.check(guard); }
      const uri = root && book.uri.startsWith('/') ? await BookTasks.source(book.uri,root) : book.uri;
      BookSourceAccess.check(guard);
      await BookSourceAccess.activate(uri); BookSourceAccess.check(guard);
      // Work only on a transient snapshot. Persisted offsets, parser version,
      // grant/root and metadata must not be reindexed or rewritten here.
      const validated = JSON.parse(JSON.stringify(book)) as Book; validated.uri = uri;
      if (!await BookSourceAccess.fingerprintCurrent(validated,guard)) { return undefined; }
      const identity = await BookTasks.identity(uri,book.format); BookSourceAccess.check(guard);
      if (identity !== book.id || !await BookSourceAccess.fingerprintCurrent(validated,guard)) { return undefined; }
      return validated;
    } catch (_) {
      BookSourceAccess.check(guard); return undefined;
    }
  }
}
