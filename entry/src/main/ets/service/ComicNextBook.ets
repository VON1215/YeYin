import { intl } from '@kit.LocalizationKit';
import { taskpool } from '@kit.ArkTS';
import { Book } from '../model/Books';
import { Library } from './Library';
import { BOOK_GROUPS_SETTING, BookGroup, groupFolderUri, groupFolderIdFromUri, parseBookGroups } from './BookGroups';
import { ComicBookOrderEntry, orderedFixedBooks, fixedBookNeighborsLinear, sameFixedBookKind } from '../model/ComicContinuous';
import { ShelfRevisionStamp, shelfRevisionSameStructure } from './ShelfRevision';

export class FixedBookNavigationPair {
  scope:string='';
  previous?:ComicBookOrderEntry;
  next?:ComicBookOrderEntry;
  catalogue:ComicBookOrderEntry[]=[];
}
class FixedNavigationSnapshot {
  scope:string='';
  kind:string='';
  rows:ComicBookOrderEntry[]=[];
  ordered?:ComicBookOrderEntry[];
  neighborId:string='';
  neighborPair?:FixedBookNavigationPair;
  stamp?:ShelfRevisionStamp;
}
const FIXED_SNAPSHOT_MAX:number=20000;
@Concurrent
function workerFixedCatalogue(serialized:string,format:string):string {
  const rows=JSON.parse(serialized) as ComicBookOrderEntry[];
  const collator=new intl.Collator('zh-CN',{numeric:true,sensitivity:'base'});
  if(taskpool.Task.isCanceled())return '[]';
  const sorted=orderedFixedBooks(rows,format,(a:string,b:string):number=>collator.compare(a,b));
  return taskpool.Task.isCanceled()?'[]':JSON.stringify(sorted);
}
export class ComicNextBook {
  private static collator:intl.Collator=new intl.Collator('zh-CN',{numeric:true,sensitivity:'base'});
  private static cached?:FixedNavigationSnapshot;
  private static family(format:string):string{return format==='pdf'?'pdf':'zip';}
  private static async groups():Promise<BookGroup[]>{
    return parseBookGroups(await Library.setting(BOOK_GROUPS_SETTING,'[]'));
  }
  /** Only a complete physical shelf snapshot with an existing structural
   * proof is eligible. The reader checks the proof again before reuse. */
  static prime(scope:string,format:string,books:Book[],stamp?:ShelfRevisionStamp):void{
    if(!scope||groupFolderIdFromUri(scope)||!stamp||books.length>FIXED_SNAPSHOT_MAX)return;
    const kind=ComicNextBook.family(format),cached=ComicNextBook.cached;
    if(cached?.scope===scope&&cached.kind===kind&&cached.stamp&&shelfRevisionSameStructure(cached.stamp,stamp))return;
    const entry=new FixedNavigationSnapshot();entry.scope=scope;entry.kind=kind;entry.stamp=stamp;
    entry.rows=books.filter((book:Book):boolean=>!book.folderUri&&!!book.id&&sameFixedBookKind(book.format,format))
      .map((book:Book):ComicBookOrderEntry=>({id:book.id,title:book.title,format:book.format}));
    ComicNextBook.cached=entry;
  }
  /** An explicitly opened folder wins. If opening from recent, only a unique
   * confirmed parent is safe. Never guess between two physical/virtual parents. */
  private static async candidateScope(current:string,requested:string,active:()=>boolean):Promise<string>{
    if(requested)return requested;
    const candidates=new Set<string>(),roots=await Library.roots();
    if(!active())return '';
    const rows=await Library.db().querySql('SELECT root_uri FROM folder_books WHERE book_id=?',[current]);
    try{while(rows.goToNextRow()){const root=rows.getString(0);if(roots.includes(root)){candidates.add(root);}}}finally{rows.close();}
    if(!active())return '';
    for(const group of await ComicNextBook.groups()){if(group.bookIds.includes(current)){candidates.add(groupFolderUri(group.id));}}
    return active()&&candidates.size===1?Array.from(candidates)[0]:'';
  }
  static async scope(current:string,requested:string,format:string='zip'):Promise<string>{
    const pair=await ComicNextBook.resolve(current,requested,format);return pair.scope;
  }
  private static async members(scope:string,format:string,active:()=>boolean):Promise<ComicBookOrderEntry[]>{
    if(!scope||!active())return [];
    const group=groupFolderIdFromUri(scope);
    if(group){
      const current=(await ComicNextBook.groups()).find((g:BookGroup):boolean=>g.id===group);
      return current&&active()?await Library.fixedNavigationRows('',current.bookIds,format,active):[];
    }
    if(!(await Library.roots()).includes(scope)||!active())return [];
    return await Library.fixedNavigationRows(scope,[],format,active);
  }
  private static async stamp():Promise<ShelfRevisionStamp|undefined>{
    try{return await Library.shelfStamp();}catch(_){return undefined;}
  }
  private static async snapshot(scope:string,format:string,active:()=>boolean,attempt:number=0):Promise<FixedNavigationSnapshot>{
    const empty=new FixedNavigationSnapshot();if(!scope||!active())return empty;
    const before=await ComicNextBook.stamp();if(!active())return empty;
    const kind=ComicNextBook.family(format),cached=ComicNextBook.cached;
    if(before&&cached?.scope===scope&&cached.kind===kind&&cached.stamp&&shelfRevisionSameStructure(before,cached.stamp)){
      console.info('R3FIXED_ORDER cache=1 rows='+cached.rows.length);return cached;
    }
    const rows=await ComicNextBook.members(scope,format,active);if(!active())return empty;
    const next=new FixedNavigationSnapshot();next.scope=scope;next.kind=kind;next.rows=rows;
    if(before){
      const after=await ComicNextBook.stamp();if(!active())return empty;
      if(!after||!shelfRevisionSameStructure(before,after)){
        // A simultaneous move, delete, edit or account change cannot lend an
        // obsolete ordering to another volume; retry at most once.
        return attempt===0?await ComicNextBook.snapshot(scope,format,active,1):empty;
      }
      next.stamp=after;if(rows.length<=FIXED_SNAPSHOT_MAX){ComicNextBook.cached=next;}
    }
    console.info('R3FIXED_ORDER scalar=1 rows='+rows.length);return next;
  }
  private static pair(snapshot:FixedNavigationSnapshot,current:string,format:string):FixedBookNavigationPair{
    if(snapshot.neighborId===current&&snapshot.neighborPair)return snapshot.neighborPair;
    const result=new FixedBookNavigationPair();
    if(!snapshot.rows.some((row:ComicBookOrderEntry):boolean=>row.id===current&&sameFixedBookKind(row.format,format)))return result;
    result.scope=snapshot.scope;
    if(snapshot.ordered){
      const index=snapshot.ordered.findIndex((row:ComicBookOrderEntry):boolean=>row.id===current);
      if(index>=0){result.previous=snapshot.ordered[index-1];result.next=snapshot.ordered[index+1];}
    }else{
      const pair=fixedBookNeighborsLinear(snapshot.rows,current,format,(a:string,b:string):number=>ComicNextBook.collator.compare(a,b));
      result.previous=pair.previous;result.next=pair.next;
    }
    snapshot.neighborId=current;snapshot.neighborPair=result;return result;
  }
  static async neighbors(scope:string,current:string,format:string,active:()=>boolean=():boolean=>true):Promise<FixedBookNavigationPair>{
    return ComicNextBook.pair(await ComicNextBook.snapshot(scope,format,active),current,format);
  }
  static async resolve(current:string,requested:string,format:string,active:()=>boolean=():boolean=>true):Promise<FixedBookNavigationPair>{
    if(!active())return new FixedBookNavigationPair();
    const scope=await ComicNextBook.candidateScope(current,requested,active);
    if(!active())return new FixedBookNavigationPair();
    return await ComicNextBook.neighbors(scope,current,format,active);
  }
  /** A catalogue exists only after the actual menu is requested. The cheap
   * same-generation ordering snapshot avoids another shelf projection. */
  static async catalogue(scope:string,current:string,format:string,active:()=>boolean):Promise<ComicBookOrderEntry[]>{
    if((format!=='zip'&&format!=='cbz')||!active())return [];
    const snapshot=await ComicNextBook.snapshot(scope,format,active);
    if(!active()||!snapshot.rows.some((row:ComicBookOrderEntry):boolean=>row.id===current))return [];
    if(snapshot.ordered)return snapshot.ordered;
    let sorted:ComicBookOrderEntry[]=[];
    if(snapshot.rows.length>128){
      const task=new taskpool.Task(workerFixedCatalogue,JSON.stringify(snapshot.rows),format);
      const timer=setInterval(()=>{if(!active()){try{taskpool.cancel(task);}catch(_){}}},40);
      try{sorted=JSON.parse(await taskpool.execute(task) as string) as ComicBookOrderEntry[];}
      catch(_){if(active()){sorted=orderedFixedBooks(snapshot.rows,format,(a:string,b:string):number=>ComicNextBook.collator.compare(a,b));}}
      finally{clearInterval(timer);}
    }else{sorted=orderedFixedBooks(snapshot.rows,format,(a:string,b:string):number=>ComicNextBook.collator.compare(a,b));}
    if(!active())return [];
    if(snapshot.stamp){
      const after=await ComicNextBook.stamp();if(!active()||!after||!shelfRevisionSameStructure(snapshot.stamp,after))return [];
    }
    snapshot.ordered=sorted;return sorted;
  }
  /** A selection is revalidated against the current exact structural proof,
   * never an unverified stale popup row; the reader still prepares the source. */
  static async target(scope:string,current:string,format:string,targetId:string):Promise<ComicBookOrderEntry|undefined>{
    if((format!=='zip'&&format!=='cbz')||!targetId||targetId===current)return undefined;
    const snapshot=await ComicNextBook.snapshot(scope,format,():boolean=>true);
    if(!snapshot.rows.some((row:ComicBookOrderEntry):boolean=>row.id===current&&sameFixedBookKind(row.format,format)))return undefined;
    return snapshot.rows.find((row:ComicBookOrderEntry):boolean=>row.id===targetId&&sameFixedBookKind(row.format,format));
  }
  static async neighbor(scope:string,current:string,format:string,direction:number):Promise<ComicBookOrderEntry|undefined>{
    if(direction!==-1&&direction!==1)return undefined;
    const pair=await ComicNextBook.neighbors(scope,current,format);
    return direction===1?pair.next:pair.previous;
  }
  static async next(scope:string,current:string):Promise<ComicBookOrderEntry|undefined>{
    return ComicNextBook.neighbor(scope,current,'zip',1);
  }
}
