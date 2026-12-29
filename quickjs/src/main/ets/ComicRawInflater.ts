import qjs from './NativeQuickJs';
export interface ComicRawInflateStep { status:number; consumed:number; produced:number; }
export class ComicRawInflater {
  private handle:object;
  private closed:boolean=false;
  constructor(){this.handle=qjs.comicRawInflateCreate();}
  step(input:ArrayBuffer,output:ArrayBuffer,finish:boolean):ComicRawInflateStep{
    if(this.closed){throw new Error('Comic inflater closed');}
    return qjs.comicRawInflateStep(this.handle,input,output,finish);
  }
  close():void{if(!this.closed){this.closed=true;qjs.comicRawInflateClose(this.handle);}}
}
