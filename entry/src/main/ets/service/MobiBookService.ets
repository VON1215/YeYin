import { fileIo as fs } from '@kit.CoreFileKit';
import { util } from '@kit.ArkTS';
import { MobiContainer, MobiIndex, MOBI_MAX_SOURCE } from '../model/MobiBookModel';
import { extractEpubText } from './EpubText';

export class MobiChapterData { paragraphs:string[]=[]; html:string=''; }
class MobiSource {
  file:fs.File; container:MobiContainer; private fingerprint:string;
  constructor(uri:string,sourceId:string,fingerprint:string,active:()=>boolean=():boolean=>true){
    if(!/^[a-f0-9]{64}$/.test(sourceId)||!fingerprint){throw new Error('MOBI/AZW3 source identity is invalid');}
    if(!active()){throw new Error("Import canceled");}this.fingerprint=fingerprint; const f=fs.openSync(uri,fs.OpenMode.READ_ONLY);this.file=f;
    try{const stat=fs.statSync(f.fd);if(!stat.isFile()||stat.size>MOBI_MAX_SOURCE||stat.size+':'+stat.mtime!==fingerprint){throw new Error('MOBI/AZW3 original changed');}
      this.container=new MobiContainer(stat.size,(pos:number,length:number):Uint8Array=>{if(!active()){throw new Error("Import canceled");}const b=new ArrayBuffer(length);const count=fs.readSync(f.fd,b,{offset:pos,length:length});return new Uint8Array(b,0,count);},(bytes:Uint8Array,enc:number):string=>util.TextDecoder.create(enc===1252?'windows-1252':'utf-8').decodeToString(bytes));
      this.check();
    }catch(e){fs.closeSync(f);throw e as Error;}
  }
  check():void {const stat=fs.statSync(this.file.fd);if(stat.size+':'+stat.mtime!==this.fingerprint){throw new Error('MOBI/AZW3 original changed');}}
  close():void {fs.closeSync(this.file);}
}
function titleFor(html:string):string {
  const heading=/<h[1-6]\b[^>]*>([\s\S]{1,4096}?)<\/h[1-6]\s*>/i.exec(html);
  if(!heading){return '';}
  const p=extractEpubText(heading[1]).paragraphs;return p.length?p[0].trim().slice(0,160):'';
}
/** Never pass imported markup to a Web/DOM component: the resulting native
 * chapter string only carries plain text/rich runs and local resource IDs. */
function normalizeMobiImages(html:string,container:MobiContainer):string {
  return html.replace(/<img\b[^>]{0,8192}>/gi,(tag:string):string=>{
    const rec=/\brecindex\s*=\s*(?:"(\d+)"|'(\d+)'|(\d+))/i.exec(tag);
    const embed=/\b(?:src|href)\s*=\s*(?:"kindle:embed:([0-9a-v]+)[^"]*"|'kindle:embed:([0-9a-v]+)[^']*')/i.exec(tag);
    let number=-1;
    if(rec){number=Number(rec[1]||rec[2]||rec[3]);}else if(embed){number=parseInt(embed[1]||embed[2],32);}
    if(!Number.isSafeInteger(number)||number<=0){return '';}
    try{const record=container.resourceRecord(number-1);return '<img src="mobi-record:'+record+'"/>'; }catch(_){return '';}
  });
}
/** Per-worker bounded session: search, export and backup validation decode
 * once, then consume source sections without reparsing the whole document. */
export class MobiReadSession {
  private source:MobiSource;private model:MobiIndex;private closed:boolean=false;
  constructor(uri:string,sourceId:string,fingerprint:string,active:()=>boolean=():boolean=>true){this.source=new MobiSource(uri,sourceId,fingerprint,active);try{this.model=this.source.container.parse();this.source.check();}catch(e){this.source.close();throw e as Error;}}
  chapter(index:number):MobiChapterData {if(this.closed||!Number.isSafeInteger(index)||index<0||index>=this.model.sections.length){throw new Error('Invalid MOBI/AZW3 chapter');}this.source.check();const data=new MobiChapterData();data.html=normalizeMobiImages(this.model.sections[index].html,this.source.container);data.paragraphs=extractEpubText(data.html).paragraphs;this.source.check();return data;}
  close():void {if(!this.closed){this.closed=true;this.model.sections=[];this.source.close();}}
}
export class MobiBookService {
  /** Metadata only: source bytes and decoded chapter contents are not written. */
  static inspect(uri:string,sourceId:string,fingerprint:string,active:()=>boolean=():boolean=>true):MobiIndex {
    const source=new MobiSource(uri,sourceId,fingerprint,active);
    try{const index=source.container.parse();index.sourceId=sourceId;index.fingerprint=fingerprint;
      for(let i=0;i<index.sections.length;i++){if(!active()){throw new Error("Import canceled");}const s=index.sections[i];s.title=s.title||titleFor(s.html)||('第'+(i+1)+'节');s.html='';}
      source.check();return index;
    }finally{source.close();}
  }
  static readChapter(uri:string,sourceId:string,fingerprint:string,index:number):MobiChapterData {
    const session=new MobiReadSession(uri,sourceId,fingerprint);try{return session.chapter(index);}finally{session.close();}
  }
  static readImage(uri:string,sourceId:string,fingerprint:string,record:number):Uint8Array {
    const source=new MobiSource(uri,sourceId,fingerprint);
    try{const out=source.container.imageRecord(record);source.check();return out;}finally{source.close();}
  }
}
