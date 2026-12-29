import { common } from '@kit.AbilityKit';
import { fileIo as fs, picker, fileUri } from '@kit.CoreFileKit';
import { photoAccessHelper } from '@kit.MediaLibraryKit';
import { deviceInfo } from '@kit.BasicServicesKit';
import { imageSaveName, imageSavePrivatePath, imageSaveSuffix } from '../model/ImageSaveName';

export class ImageSaveSource {
  path:string='';
  name:string='';
}
const IMAGE_SAVE_MAX_BYTES:number=64*1024*1024;
function sameImageSource(a:fs.Stat,b:fs.Stat):boolean{
  return a.size===b.size&&a.mtime===b.mtime&&String(a.ino)===String(b.ino);
}
/** Local original-byte export only after an explicit native picker grant.
 * The caller owns temporary sources and their cleanup. */
export class ImageLocalSave{
  private static busy:boolean=false;
  static async save(context:common.UIAbilityContext,source:ImageSaveSource,active:()=>boolean=():boolean=>true):Promise<boolean>{
    return ImageLocalSave.saveTo(context,source,active,false);
  }
  static async saveGallery(context:common.UIAbilityContext,source:ImageSaveSource,active:()=>boolean=():boolean=>true):Promise<boolean>{
    return ImageLocalSave.saveTo(context,source,active,true);
  }
  private static async saveTo(context:common.UIAbilityContext,source:ImageSaveSource,active:()=>boolean,gallery:boolean):Promise<boolean>{
    if(ImageLocalSave.busy||!active())return false;
    if(!imageSavePrivatePath(source.path,context.filesDir,context.cacheDir))throw new Error('图片来源不可用');
    ImageLocalSave.busy=true;
    let opened:fs.File|undefined;let destination:fs.File|undefined;
    let helper:photoAccessHelper.PhotoAccessHelper|undefined;
    let destinationEmpty=false,published=false;
    try{
      opened=await fs.open(source.path,fs.OpenMode.READ_ONLY);
      const before=await fs.stat(opened.fd);
      if(!before.isFile()||before.size<=0||before.size>IMAGE_SAVE_MAX_BYTES)throw new Error('图片格式或大小不受支持');
      const bytes=new ArrayBuffer(Math.min(16,before.size));
      const count=await fs.read(opened.fd,bytes,{offset:0,length:bytes.byteLength});
      if(count!==bytes.byteLength)throw new Error('图片读取失败');
      const suffix=imageSaveSuffix(new Uint8Array(bytes));
      if(!suffix)throw new Error('图片格式不受支持');
      const name=imageSaveName(source.name,suffix);
      await fs.close(opened);opened=undefined;
      if(!active())return false;
      let uris:string[]=[];
      if(gallery){
        // The system creates one media asset only after the user consents.
        // No Gallery-wide read or write permission is required.
        if(!canIUse('SystemCapability.FileManagement.PhotoAccessHelper.Core'))throw new Error('图库保存不可用，请保存到文件');
        helper=photoAccessHelper.getPhotoAccessHelper(context);
        const formats=(await helper.getSupportedPhotoFormats(photoAccessHelper.PhotoType.IMAGE))
          .map((value:string):string=>value.toLowerCase().replace(/^\./,''));
        let extension=name.substring(name.lastIndexOf('.')+1).toLowerCase();
        if(!formats.includes(extension)&&extension==='jpeg'&&formats.includes('jpg'))extension='jpg';
        if(!formats.includes(extension)&&extension==='jpg'&&formats.includes('jpeg'))extension='jpeg';
        if(!formats.includes(extension))throw new Error('图库不支持此图片格式，请保存到文件');
        const title=name.substring(0,name.lastIndexOf('.')).replace(/[\\/:*?"'`<>|{}\[\]]/g,'_').trim()||'图片';
        // Hold a verified fresh zero-position source through the system dialog.
        // This protects the selected original if a view disappears while the
        // native chooser is active; approval already authorizes this one save.
        opened=await fs.open(source.path,fs.OpenMode.READ_ONLY);
        if(!sameImageSource(before,await fs.stat(opened.fd)))throw new Error('图片已变化，请重试');
        if(!active())return false;
        const config:photoAccessHelper.PhotoCreationConfig={title:title,fileNameExtension:extension,photoType:photoAccessHelper.PhotoType.IMAGE};
        uris=await helper.showAssetsCreationDialog([fileUri.getUriFromPath(source.path)],[config]);
      }else{
        const options=new picker.DocumentSaveOptions();
        options.pickerMode=picker.DocumentPickerMode.DEFAULT;
        options.newFileNames=[name];
        options.fileSuffixChoices=['图片|'+(name.endsWith('.jpeg')?'.jpeg':suffix)];
        if(deviceInfo.sdkApiVersion>=23&&canIUse('SystemCapability.FileManagement.UserFileService.FolderSelection')){
          options.autoCreateEmptyFile=false;
        }
        uris=await new picker.DocumentViewPicker(context).save(options);
      }
      if(!uris||uris.length===0||(!gallery&&!active()))return false;
      if(uris.length!==1||(gallery?!uris[0].startsWith('file://media/Photo/'):!uris[0].startsWith('file://')))throw new Error('保存位置不可用');
      // Reopen from byte zero and verify the same source before writing.
      if(!opened)opened=await fs.open(source.path,fs.OpenMode.READ_ONLY);
      if(!sameImageSource(before,await fs.stat(opened.fd)))throw new Error('图片已变化，请重试');
      if(!gallery&&!active())return false;
      destination=await fs.open(uris[0],fs.OpenMode.CREATE|fs.OpenMode.WRITE_ONLY);
      const dest=await fs.stat(destination.fd);
      if(destination.path===opened.path||(String(dest.ino)!=='0'&&String(dest.ino)===String(before.ino))||dest.size!==0){
        throw new Error('请选择新的空文件');
      }
      destinationEmpty=true;
      if(!gallery&&!active())return false;
      await fs.copyFile(opened.fd,destination.fd);
      if(!gallery&&!active())return false;
      if(!sameImageSource(before,await fs.stat(opened.fd))||(await fs.stat(destination.fd)).size!==before.size)throw new Error('图片保存不完整');
      await fs.fsync(destination.fd);
      if(!gallery&&!active())return false;
      published=true;return true;
    }finally{
      if(destination){
        if(destinationEmpty&&!published){try{await fs.truncate(destination.fd,0);await fs.fsync(destination.fd);}catch(_){}}
        try{await fs.close(destination);}catch(_){}
      }
      if(opened){try{await fs.close(opened);}catch(_){}}
      if(helper){try{await helper.release();}catch(_){}}
      ImageLocalSave.busy=false;
    }
  }
}
