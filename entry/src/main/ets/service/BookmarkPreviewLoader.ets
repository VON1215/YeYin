import { Book } from '../model/Books';
import { BookTasks } from './BookTasks';
import { BookmarkPreviewRequest, BookmarkPreviewResult, bookmarkNeedsContext, bookmarkPreviewKey } from '../model/BookmarkPreview';
class PreviewJob {
  book: Book = new Book();
  request: BookmarkPreviewRequest = new BookmarkPreviewRequest();
  active: () => boolean = (): boolean => false;
  publish: (key: string, quote: string) => void = (_: string, __: string): void => {};
}
/** Only actual visible row callbacks enqueue work. Coalesce same-chapter rows
 * for one worker, keep one bounded queue, and publish only active projections. */
export class BookmarkPreviewLoader {
  private pending: Map<string,PreviewJob> = new Map<string,PreviewJob>();
  private inFlight: Set<string> = new Set<string>();
  private timer: number = -1;
  private running: boolean = false;
  private generation: number = 0;
  private cancelTask: (() => void) | undefined = undefined;
  request(book: Book, row: BookmarkPreviewRequest, active: () => boolean, publish: (key: string, quote: string) => void): void {
    if (!active() || !book.fingerprint || !bookmarkNeedsContext(row) || !Number.isInteger(row.chapter) ||
        row.chapter < 0 || row.chapter >= book.chapters.length) { return; }
    const key = bookmarkPreviewKey(book.id,book.fingerprint,book.parserVersion,row);
    if(this.inFlight.has(key)){return;}
    const job = new PreviewJob(); job.book = book; job.request = row; job.active = active; job.publish = publish;
    this.pending.set(key,job);
    while(this.pending.size>32){
      const first=this.pending.keys().next();if(first.done){break;}this.pending.delete(first.value);
    }
    if (!this.running && this.timer < 0) {
      this.timer=setTimeout(():void=>{this.timer=-1;this.drain();},0);
    }
  }
  cancel(): void {
    this.generation++; this.pending.clear(); this.inFlight.clear();
    if(this.timer>=0){clearTimeout(this.timer);this.timer=-1;}
    if(this.cancelTask){this.cancelTask();this.cancelTask=undefined;}
  }
  private async drain(): Promise<void> {
    if(this.running){return;}
    this.running=true;
    try {
      while(this.pending.size>0){
        const entries=Array.from(this.pending.entries());
        const first=entries.find((entry:[string,PreviewJob]):boolean=>entry[1].active());
        if(!first){this.pending.clear();break;}
        const book=first[1].book,chapter=first[1].request.chapter,generation=this.generation;
        const group: [string,PreviewJob][]=[];
        for(const entry of entries){
          const job=entry[1];
          if(!job.active()){this.pending.delete(entry[0]);continue;}
          if(job.book.id===book.id&&job.book.fingerprint===book.fingerprint&&job.book.parserVersion===book.parserVersion&&job.request.chapter===chapter){
            this.pending.delete(entry[0]);this.inFlight.add(entry[0]);group.push(entry);
          }
        }
        try{
          const rows=group.map((entry:[string,PreviewJob]):BookmarkPreviewRequest=>entry[1].request);
          const result=await BookTasks.bookmarkPreviews(book,chapter,rows,(cancel:()=>void):void=>{this.cancelTask=cancel;});
          if(generation!==this.generation){continue;}
          const byId=new Map<string,string>();
          for(const item of result){byId.set(item.id,item.quote);}
          for(const entry of group){
            const quote=byId.get(entry[1].request.id);
            if(quote!==undefined&&entry[1].active()){entry[1].publish(entry[0],quote);}
          }
        }catch(_){/* Retain saved quote on every failure. */}
        finally{this.cancelTask=undefined;for(const entry of group){this.inFlight.delete(entry[0]);}}
      }
    }finally{this.running=false;}
  }
}
