import { fileIo as fs } from '@kit.CoreFileKit';
import { taskpool, util } from '@kit.ArkTS';
import { selectCompatibleVoiceImport, LegacyVoiceImportSelection } from './LegacyVoiceConfig';

@Concurrent
function prepareVoiceImport(uri: string): LegacyVoiceImportSelection {
  const file=fs.openSync(uri,fs.OpenMode.READ_ONLY);
  let raw:string='';
  try{
    const size=fs.statSync(file.fd).size;
    if(!Number.isSafeInteger(size)||size<=0||size>262144){throw new Error('音色配置文件过大');}
    const buffer=new ArrayBuffer(size);
    const count=fs.readSync(file.fd,buffer);
    if(count!==size||fs.statSync(file.fd).size!==size){throw new Error('音色配置文件读取失败');}
    raw=util.TextDecoder.create().decodeToString(new Uint8Array(buffer,0,count));
  }finally{fs.closeSync(file);}
  return selectCompatibleVoiceImport(raw,true);
}
export class VoiceImportTasks {
  static async prepare(uri:string):Promise<LegacyVoiceImportSelection>{
    return await taskpool.execute(new taskpool.Task(prepareVoiceImport,uri)) as LegacyVoiceImportSelection;
  }
}
