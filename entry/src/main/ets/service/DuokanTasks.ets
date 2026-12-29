import { taskpool } from '@kit.ArkTS';
import { Book } from '../model/Books';
import { DuokanSourceRow, DuokanReadingRow } from '../model/DuokanMigration';
import { analyzeDuokanBook, DuokanBookResult } from './DuokanBookAnalysis';
import { ReadingDataCompositeV3 } from '../model/ReadingDataCompositeV3';
import { UnresolvedAnnotationArchive } from '../model/UnresolvedAnnotations';
import { encodeLocalReadingDataV4 } from '../model/LocalReadingDataV4';

// A single book is a bounded independent work unit. Read the verified original
// directly on the background thread; never clone its text or byte buffers.
@Concurrent
async function workerDuokanBook(cacheRoot:string,metadata:string,size:number,sourceRows:string,readingRow:string,withAnnotations:boolean):Promise<string>{
  const book=JSON.parse(metadata) as Book;
  const rows=JSON.parse(sourceRows) as DuokanSourceRow[];
  const reading=readingRow?JSON.parse(readingRow) as DuokanReadingRow:undefined;
  const result=await analyzeDuokanBook(cacheRoot,book,size,rows,reading,withAnnotations,():boolean=>!taskpool.Task.isCanceled());
  return JSON.stringify(result);
}

@Concurrent
function workerDuokanEncode(portable:string,unresolved:string):string{
  if(taskpool.Task.isCanceled())throw new Error('Migration cancelled');
  const raw=encodeLocalReadingDataV4(JSON.parse(portable) as ReadingDataCompositeV3,JSON.parse(unresolved) as UnresolvedAnnotationArchive);
  if(taskpool.Task.isCanceled())throw new Error('Migration cancelled');
  return raw;
}

export class DuokanTasks {
  static async encode(archive:ReadingDataCompositeV3,pending:UnresolvedAnnotationArchive,active:()=>boolean):Promise<string>{
    if(!active())throw new Error('Migration cancelled');
    const task=new taskpool.Task(workerDuokanEncode,JSON.stringify(archive),JSON.stringify(pending));
    return await DuokanTasks.run(task,active);
  }
  static async resolve(cacheRoot:string,book:Book,size:number,rows:DuokanSourceRow[],reading:DuokanReadingRow|undefined,
    withAnnotations:boolean,active:()=>boolean):Promise<DuokanBookResult>{
    if(!active())throw new Error('Migration cancelled');
    const task=new taskpool.Task(workerDuokanBook,cacheRoot,JSON.stringify(book),size,JSON.stringify(rows),reading?JSON.stringify(reading):'',withAnnotations);
    return JSON.parse(await DuokanTasks.run(task,active)) as DuokanBookResult;
  }
  private static async run(task:taskpool.Task,active:()=>boolean):Promise<string>{
    // Active belongs to the caller's page/operation ticket. It is deliberately
    // not serialized as a closure. Cancellation reaches the task cooperatively.
    let canceled=false;
    const timer=setInterval(()=>{if(!active()&&!canceled){canceled=true;try{taskpool.cancel(task);}catch(_){}}},50);
    try{
      const raw=await taskpool.execute(task) as string;
      if(canceled||!active())throw new Error('Migration cancelled');
      return raw;
    }finally{clearInterval(timer);}
  }
}
