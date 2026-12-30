import { fileIo as fs } from '@kit.CoreFileKit';
import { taskpool, util } from '@kit.ArkTS';
import { selectCompatibleVoiceImport, LegacyVoiceImportSelection } from './LegacyVoiceConfig';

@Concurrent
function prepareVoiceImport(uri: string): LegacyVoiceImportSelection {
  const file=fs.openSync(uri,fs.OpenMode.READ_ONLY);
  let raw:string='';
  try{
    const stat=fs.statSync(file.fd),size=stat.size;
    if(!Number.isSafeInteger(size)||size<=0||size>262144){throw new Error('Voice file exceeds limits');}
    const buffer=new ArrayBuffer(size);
    const bytes=new Uint8Array(buffer);
    let count=0;
    for(let attempt=0;count<size&&attempt<32;attempt++){
      const remaining=size-count;
      const part=count===0?buffer:new ArrayBuffer(Math.min(remaining,65536));
      const read=fs.readSync(file.fd,part,{offset:count,length:part.byteLength});
      if(!Number.isSafeInteger(read)||read<=0||read>part.byteLength)throw new Error('Voice file read failed');
      if(count>0)bytes.set(new Uint8Array(part,0,read),count);
      count+=read;
    }
    const after=fs.statSync(file.fd);
    if(count!==size||after.size!==size||after.mtime!==stat.mtime)throw new Error('Voice file changed');
    let encoding='utf-8',offset=0;
    if((bytes[0]===0&&bytes[1]===0&&bytes[2]===254&&bytes[3]===255)||
      (bytes[0]===255&&bytes[1]===254&&bytes[2]===0&&bytes[3]===0))throw new Error('Unsupported voice JSON encoding');
    if(bytes[0]===239&&bytes[1]===187&&bytes[2]===191)offset=3;
    else if(bytes[0]===255&&bytes[1]===254){encoding='utf-16le';offset=2;}
    else if(bytes[0]===254&&bytes[1]===255){encoding='utf-16be';offset=2;}
    else {
      // BOM-less UTF16 is recognized only from an unambiguous ASCII JSON
      // root, with ordinary JSON whitespace and zero high bytes.
      for(let i=0;i+1<size;i+=2){
        const a=bytes[i],b=bytes[i+1];
        if(a!==0&&b!==0||a===0&&b===0)break;
        const c=a||b;
        if(c===32||c===9||c===10||c===13)continue;
        if(c===91||c===123)encoding=b===0?'utf-16le':'utf-16be';
        break;
      }
    }
    if(encoding!=='utf-8'&&(size-offset)%2!==0)throw new Error('Invalid UTF16 voice JSON');
    raw=util.TextDecoder.create(encoding,{fatal:true,ignoreBOM:true}).decodeToString(new Uint8Array(buffer,offset,size-offset));
    if(raw.charCodeAt(0)===0xfeff)throw new Error('Unexpected voice JSON BOM');
  }finally{fs.closeSync(file);}
  return selectCompatibleVoiceImport(raw,true);
}
export class VoiceImportTasks {
  static async prepare(uri:string):Promise<LegacyVoiceImportSelection>{
    return await taskpool.execute(new taskpool.Task(prepareVoiceImport,uri)) as LegacyVoiceImportSelection;
  }
}
