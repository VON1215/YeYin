import { taskpool } from '@kit.ArkTS';
import { image } from '@kit.ImageKit';
import { ComicZipEntry, COMIC_ZIP_INLINE_PAGE } from '../model/ComicZip';
import { BusinessError } from '@kit.BasicServicesKit';
import { comicLargeStage } from '../model/ComicNativeDiagnostics';
import { decodeComicPage } from './ComicBook';
@Concurrent
async function workerComicPage(uri:string,fingerprint:string,directoryStart:number,metadata:string,width:number,height:number,cacheRoot:string):Promise<image.PixelMap>{
  const entry=JSON.parse(metadata) as ComicZipEntry;const large=entry.size>COMIC_ZIP_INLINE_PAGE||entry.compressedSize>COMIC_ZIP_INLINE_PAGE;
  let result:image.PixelMap|undefined;
  try{
    result=await decodeComicPage(uri,fingerprint,directoryStart,entry,width,height,-1,():boolean=>!taskpool.Task.isCanceled(),cacheRoot,false,true);
    if(taskpool.Task.isCanceled()){throw new Error('页面读取取消');}
    result.setTransferDetached(true);const published=result;result=undefined;return published;
  }catch(e){if(large){const code=(e as BusinessError)?.code;console.warn(comicLargeStage('worker',typeof code==='number'?code:0));}throw e as Error;}
  finally{if(result){await result.release();}}
}
export class ComicPageTasks {
  static async load(uri:string,fingerprint:string,directoryStart:number,entry:ComicZipEntry,width:number,height:number,cacheRoot:string='',active:()=>boolean=():boolean=>true):Promise<image.PixelMap>{
    if(!active()){throw new Error('Comic page request canceled');}
    const task=new taskpool.Task(workerComicPage,uri,fingerprint,directoryStart,JSON.stringify(entry),width,height,cacheRoot);
    let canceled=false;
    const timer=setInterval(()=>{if(!active()&&!canceled){canceled=true;try{taskpool.cancel(task);}catch(_){}}},40);
    try{return await taskpool.execute(task) as image.PixelMap;}
    catch(e){
      // API20+ cancellation can reject with the final execution result if
      // a worker finished before its cancellation check. Release ownership.
      if(canceled){const late=(e as BusinessError<taskpool.TaskResult>).data?.result as image.PixelMap|undefined;
        if(late){try{await late.release();}catch(_){}}}
      throw e as Error;
    }finally{clearInterval(timer);}
  }
}