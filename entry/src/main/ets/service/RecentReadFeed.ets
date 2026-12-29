import { Book,shelfChapterCount } from '../model/Books';

/** A display-only snapshot of an actual local read; never copy text/chapters. */
export function recentReadBook(book:Book,chapter:number,paragraph:number,character:number,lastRead:number):Book{
  const row=new Book();row.id=book.id;row.title=book.title;row.titleSource=book.titleSource;row.author=book.author;
  row.authorVersion=book.authorVersion;row.authorSource=book.authorSource;row.uri=book.uri;row.sourceRoot=book.sourceRoot;
  row.parserVersion=book.parserVersion;row.fingerprint=book.fingerprint;row.format=book.format;row.encoding=book.encoding;
  row.cover=book.cover;row.cache=book.cache;row.importedOrder=book.importedOrder;row.shelfChapterCount=shelfChapterCount(book);
  row.chapter=chapter;row.paragraph=paragraph;row.character=character;row.lastRead=lastRead;return row;
}
export class RecentReadEvent{
  sequence:number=0;kind:string='pending';book:Book=new Book();
}
/** Local-only feed from the existing progress writer. No database reads, no network. */
export class RecentReadFeed{
  private static serial:number=0;
  private static listeners:Set<(event:RecentReadEvent)=>void>=new Set<(event:RecentReadEvent)=>void>();
  static subscribe(fn:(event:RecentReadEvent)=>void):()=>void{
    RecentReadFeed.listeners.add(fn);return ():void=>{RecentReadFeed.listeners.delete(fn);};
  }
  static capture(book:Book,chapter:number,paragraph:number,character:number,lastRead:number):RecentReadEvent|undefined{
    if(!book.id||!Number.isFinite(lastRead)||lastRead<=0||!RecentReadFeed.listeners.size){return undefined;}
    const event=new RecentReadEvent();event.sequence=++RecentReadFeed.serial;event.book=recentReadBook(book,chapter,paragraph,character,lastRead);return event;
  }
  static invalidate(id:string):void{const event=new RecentReadEvent();event.sequence=++RecentReadFeed.serial;event.book.id=id;RecentReadFeed.send(event,'remove');}
  static send(event:RecentReadEvent|undefined,kind:string):void{
    if(!event){return;}const next=new RecentReadEvent();next.sequence=event.sequence;next.book=event.book;next.kind=kind;
    RecentReadFeed.listeners.forEach((listener:(event:RecentReadEvent)=>void)=>{try{listener(next);}catch(_){}});
  }
}
const RECENT_MAX:number=5;
export class RecentReadProjection{
  private base:Book[]=[];
  private pending:Map<string,RecentReadEvent>=new Map<string,RecentReadEvent>();
  private version:number=0;
  private initialized:boolean=false;
  revision():number{return this.version;}
  private merge(base:Book[],book:Book):Book[]{
    const existing=base.find((row:Book):boolean=>row.id===book.id);
    if(existing&&existing.lastRead>book.lastRead){return base;}
    if(existing&&existing.lastRead===book.lastRead){return base.map((row:Book):Book=>row.id===book.id?book:row);}
    // Keep the DB's existing tie order for other books. A newer local read
    // is placed in order by the actual lastRead timestamp only.
    const rows=base.filter((row:Book):boolean=>row.id!==book.id);rows.unshift(book);
    return rows.sort((a:Book,b:Book):number=>b.lastRead-a.lastRead).slice(0,RECENT_MAX);
  }
  setBase(rows:Book[],revision:number):void{
    if(revision===this.version){this.base=rows.slice(0,RECENT_MAX);this.initialized=true;}
    else if(!this.initialized){let base=rows.slice(0,RECENT_MAX);for(const row of this.base){base=this.merge(base,row);}this.base=base;this.initialized=true;}
  }
  apply(event:RecentReadEvent):void{
    this.version++;const id=event.book.id;const last=this.pending.get(id);
    if(event.kind==='pending'){
      if(!last||last.sequence<event.sequence){this.pending.set(id,event);}
      if(this.pending.size>16){const oldest=this.pending.keys().next();if(!oldest.done){this.pending.delete(oldest.value);}}
    }else{
      if(event.kind==='commit'){this.base=this.merge(this.base,event.book);}
      if(last&&last.sequence===event.sequence){this.pending.delete(id);}
    }
  }
  remove(id:string):void{this.version++;this.pending.delete(id);this.base=this.base.filter((row:Book):boolean=>row.id!==id);}
  rows():Book[]{
    let rows=this.base.slice();this.pending.forEach((event:RecentReadEvent)=>{rows=this.merge(rows,event.book);});return rows;
  }
}
