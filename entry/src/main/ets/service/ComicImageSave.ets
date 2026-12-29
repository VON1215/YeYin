import { taskpool } from '@kit.ArkTS';
import { common } from '@kit.AbilityKit';
import { BusinessError } from '@kit.BasicServicesKit';
import { ComicZipEntry,ComicZipIndex } from '../model/ComicZip';
import { stageComicZipPage,ComicStagedPage,releaseComicSaveStage } from './ComicZip';
import { ImageLocalSave,ImageSaveSource } from './ImageLocalSave';

@Concurrent
async function stageOriginalImage(uri:string,fingerprint:string,directoryStart:number,metadata:string,root:string):Promise<string>{
  const index=new ComicZipIndex();index.fingerprint=fingerprint;index.directoryStart=directoryStart;
  let staged:ComicStagedPage|undefined;let path:string='';
  const active=():boolean=>!taskpool.Task.isCanceled();
  try{
    staged=await stageComicZipPage(uri,index,JSON.parse(metadata) as ComicZipEntry,root,-1,active);
    if(!active()){throw new Error('Image save canceled');}
    path=staged.transferPath();staged=undefined;
    if(!active()){throw new Error('Image save canceled');}
    const result=path;path='';return result;
  }finally{if(staged){staged.close();}if(path){releaseComicSaveStage(root,path);}}
}

/** Save one exact archive entry, not the onscreen PixelMap. The worker uses
 * the existing checked 512 KiB STORE/DEFLATE pipeline; no archive-wide unzip,
 * JPEG recompression, or native FD crossing the worker boundary. */
export class ComicImageSave {
  private static running:boolean=false;
  static async save(context:common.UIAbilityContext,uri:string,fingerprint:string,directoryStart:number,entry:ComicZipEntry,root:string,page:number,active:()=>boolean,foreground:()=>boolean,toGallery:boolean=true):Promise<boolean>{
    const stageActive=():boolean=>active()&&foreground();
    if(ComicImageSave.running||!stageActive()){return false;}
    ComicImageSave.running=true;
    let path:string='';let timer:number=-1;let canceled:boolean=false;
    try{
      const task=new taskpool.Task(stageOriginalImage,uri,fingerprint,directoryStart,JSON.stringify(entry),root);
      timer=setInterval(()=>{if(!stageActive()&&!canceled){canceled=true;try{taskpool.cancel(task);}catch(_){}}},40);
      try{path=await taskpool.execute(task) as string;}
      catch(e){if(canceled){const late=(e as BusinessError<taskpool.TaskResult>).data?.result as string|undefined;if(late){releaseComicSaveStage(root,late);}return false;}throw e as Error;}
      finally{clearInterval(timer);timer=-1;}
      if(!stageActive()||!path){return false;}
      const source=new ImageSaveSource();source.path=path;source.name='漫画-第'+(page+1)+'页';
      return toGallery?await ImageLocalSave.saveGallery(context,source,active):await ImageLocalSave.save(context,source,active);
    }finally{if(timer>=0){clearInterval(timer);}if(path){releaseComicSaveStage(root,path);}ComicImageSave.running=false;}
  }
}
