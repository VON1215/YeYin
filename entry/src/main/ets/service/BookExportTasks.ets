import { taskpool } from '@kit.ArkTS';
import { Book } from '../model/Books';
import { BatchRule } from './ShelfBatch';
import { exportSelectedBook } from './BookExport';
@Concurrent
async function exportBookWorker(book:Book,rules:BatchRule[],uri:string,cacheDir:string):Promise<number>{
  return await exportSelectedBook(book,rules,uri,cacheDir,():boolean=>!taskpool.Task.isCanceled());
}
/** Only one book worker is submitted at a time by the shelf; no whole-book
 * text or temporary file handle crosses the TaskPool boundary. */
export class BookExportTasks{
  static async write(book:Book,rules:BatchRule[],uri:string,cacheDir:string):Promise<number>{
    if(book.format==='pdf'){return await exportSelectedBook(book,rules,uri,cacheDir,():boolean=>true);}
    return await taskpool.execute(new taskpool.Task(exportBookWorker,book,rules,uri,cacheDir)) as number;
  }
}
