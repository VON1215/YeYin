/** One format capability registry. Alias handling never changes the original SHA-256 identity. */
export const BOOK_EXTENSIONS: string[] = ['txt','epub','pdf','cbz','zip','mobi','azw3'];
export const COMIC_PARSER_VERSION: number = 101;
export const FIXED_PDF_PARSER_VERSION: number = 102;
export function supportedBookFormat(value: string): boolean { return BOOK_EXTENSIONS.includes(value); }
export function bookFormatFromName(name: string): string {
  const match=/\.([a-z0-9]+)$/i.exec(name);
  const value=match?match[1].toLowerCase():'';
  return supportedBookFormat(value)?value:'';
}
export function isComicFormat(format: string): boolean { return format==='cbz'||format==='zip'; }
export function fixedPageFormat(format: string): boolean { return isComicFormat(format)||format==='pdf'; }
export function isMobiFormat(format:string):boolean{return format==='mobi'||format==='azw3';}
export function richTextBookFormat(format:string):boolean{return format==='epub'||isMobiFormat(format);}
export function textBookFormat(format: string): boolean { return format==='txt'||richTextBookFormat(format); }
export function equivalentBookFormat(a:string,b:string):boolean{return a===b||(isComicFormat(a)&&isComicFormat(b))||(isMobiFormat(a)&&isMobiFormat(b));}
export function bookSizeLimit(format:string):number{
  if(isComicFormat(format))return 16*1024*1024*1024;
  if(format==='pdf')return 512*1024*1024;
  if(isMobiFormat(format))return 2147483648;
  return textBookFormat(format)?64*1024*1024:0;
}
export function validateBookSize(format:string,size:number):void{
  if(!Number.isSafeInteger(size)||size<=0||size>bookSizeLimit(format)){throw new Error('文件为空、超过支持大小或格式不受支持');}
}
export function fixedPagePositionValid(page:number,count:number,paragraph:number,character:number):boolean{
  return Number.isSafeInteger(page)&&Number.isSafeInteger(count)&&page>=0&&page<count&&paragraph===0&&character===0;
}
export function fixedPageProgress(page:number,count:number):number{
  return fixedPagePositionValid(page,count,0,0)?Math.round((page+1)*10000/count):0;
}
/** Bounded single-image dimension including panoramic pages. */
export function comicDecodeSize(width:number,height:number,maxWidth:number,maxHeight:number):number[]{
  if(!Number.isFinite(width)||!Number.isFinite(height)||width<1||height<1||width>32768||height>32768||width*height>80000000)throw new Error('漫画图片尺寸超限');
  const w=Math.max(1,Math.min(3072,Math.floor(maxWidth))),h=Math.max(1,Math.min(4096,Math.floor(maxHeight)));
  const scale=Math.min(1,w/width,h/height,Math.sqrt(8000000/(width*height)));
  return [Math.max(1,Math.floor(width*scale)),Math.max(1,Math.floor(height*scale))];
}
/** Width-led reader decode: continuous pages can be much taller than a
 * screen; limiting their full-image height to one viewport blurs all text.
 * Normal pages stay within 16MiB RGBA; a zoomed focused page may use 32MiB.
 * The reader still owns bounded visible maps and only the center zooms. */
export function comicReaderDecodeSize(width:number,height:number,maxWidth:number):number[]{
  if(!Number.isFinite(width)||!Number.isFinite(height)||width<1||height<1||width>32768||height>32768||width*height>80000000){throw new Error('漫画图片尺寸超限');}
  const w=Math.max(1,Math.min(3072,Math.floor(maxWidth)));
  const pixels=w>1440?8000000:4000000;
  const scale=Math.min(1,w/width,16384/height,Math.sqrt(pixels/(width*height)));
  return [Math.max(1,Math.floor(width*scale)),Math.max(1,Math.floor(height*scale))];
}
