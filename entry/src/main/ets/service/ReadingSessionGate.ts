interface ReadingSessionBook { id:string; }

/** In-process only: deletion revokes every admitted reader/narration clone.
 * Never persisted, hashed, passed to a task pool or included in book metadata. */
export class ReadingSessionLease {
  readonly id: string;
  valid: boolean = true;
  constructor(id: string) { this.id=id; }
}

export class ReadingSessionGate {
  private live: Map<string,ReadingSessionLease> = new Map<string,ReadingSessionLease>();
  private owners: WeakMap<ReadingSessionBook,ReadingSessionLease> = new WeakMap<ReadingSessionBook,ReadingSessionLease>();
  private listeners: Set<(id:string)=>void> = new Set<(id:string)=>void>();

  begin(id:string): ReadingSessionLease {
    let lease=this.live.get(id);
    if(!lease) {
      lease=new ReadingSessionLease(id);
      if(id){this.live.set(id,lease);}
    }
    return lease;
  }
  attach(book:ReadingSessionBook,lease:ReadingSessionLease):void {
    if(book.id===lease.id){this.owners.set(book,lease);}
  }
  capture(book:ReadingSessionBook):ReadingSessionLease {
    let lease=this.owners.get(book);
    if(!lease){lease=this.begin(book.id);this.attach(book,lease);}
    return lease;
  }
  copy(source:ReadingSessionBook,target:ReadingSessionBook):void {
    if(source.id===target.id){this.attach(target,this.capture(source));}
  }
  current(lease:ReadingSessionLease,id:string):boolean {
    return !!id&&lease.id===id&&lease.valid&&this.live.get(id)===lease;
  }
  revoke(id:string):void {
    const lease=this.live.get(id);
    if(lease){lease.valid=false;this.live.delete(id);}
    this.listeners.forEach((fn:(id:string)=>void):void=>{try{fn(id);}catch(_){}});
  }
  subscribe(fn:(id:string)=>void):()=>void {
    this.listeners.add(fn);return ():void=>{this.listeners.delete(fn);};
  }
}

export const readingSessionGate:ReadingSessionGate=new ReadingSessionGate();
