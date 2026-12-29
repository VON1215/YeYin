import { taskpool } from '@kit.ArkTS';
import { Book } from '../model/Books';
import { fixedPageFormat, fixedPagePositionValid, isMobiFormat } from '../model/BookFormats';
import { ValidationPosition } from '../model/ReadingAnchorValidation';
import { ReadingDataBook, READING_DATA_MAX_ANNOTATIONS } from '../model/ReadingDataArchive';
import { ReadingAnchorGroup, ReadingAnchorBatchResult, prepareReadingAnchorGroups, readingAnchorCharacterBudget, validateReadingAnchorBatch } from '../model/ReadingAnchorValidation';
import { loadChapter } from './BookParsing';
import { MobiReadSession } from './MobiBookService';
import { mobiChapterIndex } from '../model/MobiReadingRoute';

@Concurrent
async function workerReadingAnchorBatch(metadata:string,rawGroups:string,complete:boolean,budget:number):Promise<string> {
  const b=JSON.parse(metadata) as Book;
  const groups=JSON.parse(rawGroups) as ReadingAnchorGroup[];
  if(b.chapters.length!==groups.length){throw new Error('Reading anchor metadata mismatch');}
  const byChapter=new Map<number,number>();
  for(let i=0;i<groups.length;i++)byChapter.set(groups[i].chapter,i);
  const mobi=isMobiFormat(b.format)?new MobiReadSession(b.uri,b.id,b.fingerprint):undefined;
  try {
  const result=await validateReadingAnchorBatch(groups,async (chapter:number):Promise<string[]>=>{
    const index=byChapter.get(chapter);if(index===undefined)throw new Error('Reading anchor chapter missing');
    return mobi?mobi.chapter(mobiChapterIndex(b.chapters[index].path)).paragraphs:loadChapter(b,index);
  },():boolean=>!taskpool.Task.isCanceled(),complete,budget);
  return JSON.stringify(result);
  } finally { if(mobi){mobi.close();} }
}

/** Each worker receives only referenced chapter descriptors and coordinates.
 * Whole chapter paragraphs never cross the worker boundary or enter UI memory.
 * Host retains the cumulative budget, the transaction, and the source guard. */
export class ReadingAnchorTasks {
  static async validate(book:Book,incoming:ReadingDataBook,guard:()=>boolean,complete:boolean):Promise<boolean>{
    if(!guard())return false;
    const groups=prepareReadingAnchorGroups(book.chapters.length,incoming,complete,READING_DATA_MAX_ANNOTATIONS);
    if(groups===undefined)return false;
    if(book.format!=='txt'&&book.format!=='epub'&&fixedPageFormat(book.format)){return guard()&&groups.every((group:ReadingAnchorGroup):boolean=>group.positions.every((position:ValidationPosition):boolean=>fixedPagePositionValid(group.chapter,book.chapters.length,position.paragraph,position.character)));}
    let budget=readingAnchorCharacterBudget(complete);
    // Bound each TaskPool CPU/IO job rather than relying on its three-minute
    // upper limit for arbitrary many chapters. Never run multiple batches of
    // the same book concurrently. Order and cumulative budgets stay unchanged.
    const batchSize=24;
    for(let start=0;start<groups.length;start+=batchSize){
      if(!guard())return false;
      const batch=groups.slice(start,start+batchSize);
      const source=new Book();source.id=book.id;source.uri=book.uri;source.fingerprint=book.fingerprint;source.format=book.format;
      source.encoding=book.encoding;source.parserVersion=book.parserVersion;source.cache=book.cache;source.sourceRoot=book.sourceRoot;
      source.chapters=batch.map((group:ReadingAnchorGroup)=>book.chapters[group.chapter]);
      const task=new taskpool.Task(workerReadingAnchorBatch,JSON.stringify(source),JSON.stringify(batch),complete,budget);
      let canceled=false;
      const timer=setInterval(()=>{if(!guard()&&!canceled){canceled=true;try{taskpool.cancel(task);}catch(_){}}},50);
      try{
        const raw=await taskpool.execute(task) as string;
        if(canceled||!guard())return false;
        const result=JSON.parse(raw) as ReadingAnchorBatchResult;
        if(!result.valid||!Number.isSafeInteger(result.characters)||result.characters<0||result.characters>budget)return false;
        budget-=result.characters;
      }catch(_){return false;}finally{clearInterval(timer);}
    }
    return guard();
  }
}
