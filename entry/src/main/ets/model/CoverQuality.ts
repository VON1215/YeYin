/** Portrait envelope for sharp high-DPR shelf covers. Never change the source aspect. */
export const COVER_WIDTH:number=768;
export const COVER_HEIGHT:number=1152;
export const COVER_PIXELS:number=COVER_WIDTH*COVER_HEIGHT;
export const COVER_FILE_BYTES:number=4*1024*1024;
export const COVER_CURRENT:string='/.cover-thumbnail-v3.png';
export const COVER_PREVIOUS:string='/.cover-thumbnail-v2.png';
export const COVER_LEGACY:string='/.cover-thumbnail-v1.png';
export function coverDecodeSize(width:number,height:number,vector:boolean=false):number[]{
  if(!Number.isFinite(width)||!Number.isFinite(height)||width<=0||height<=0){throw new Error('Invalid cover size');}
  const scale=Math.min(vector?Number.POSITIVE_INFINITY:1,COVER_WIDTH/width,COVER_HEIGHT/height,Math.sqrt(COVER_PIXELS/(width*height)));
  return [Math.max(1,Math.floor(width*scale)),Math.max(1,Math.floor(height*scale))];
}
/** Source-dependent derivative name for extracted/custom art; never overwrite the source. */
export function coverDerivativePath(cache:string,source:string):string{
  let hash=2166136261;
  for(let i=0;i<source.length;i++){hash=Math.imul(hash^source.charCodeAt(i),16777619);}
  return cache+'/.cover-thumbnail-v3-'+(hash>>>0).toString(16)+'.png';
}
export function currentCoverPath(path:string):boolean{return /\/\.cover-thumbnail-v3(?:-[a-f0-9]+)?\.png$/.test(path);}
export function legacyCoverPath(path:string):boolean{return path.endsWith(COVER_LEGACY);}

/** Preserve the center region used by all existing shelf cover frames (0.69,
 * 0.73, record 40/56; mini cells retain a wider margin). Cropping to the
 * generous 0.5..1.0 envelope first avoids discarding useful pixels merely
 * because the complete original is a panorama/long strip. */
export class CoverRegion {
  x:number=0;y:number=0;width:number=0;height:number=0;outputWidth:number=0;outputHeight:number=0;
}
export function coverRegion(width:number,height:number,vector:boolean=false):CoverRegion {
  if(!Number.isFinite(width)||!Number.isFinite(height)||width<=0||height<=0){throw new Error('Invalid cover size');}
  const result=new CoverRegion();result.width=Math.floor(width);result.height=Math.floor(height);
  if(width>height){result.width=Math.floor(height);result.x=Math.floor((width-result.width)/2);}
  else if(height>width*2){result.height=Math.floor(width*2);result.y=Math.floor((height-result.height)/2);}
  result.width=Math.max(1,result.width);result.height=Math.max(1,result.height);
  const size=coverDecodeSize(result.width,result.height,vector);result.outputWidth=size[0];result.outputHeight=size[1];return result;
}
export function coverRegionNeeded(width:number,height:number):boolean{return width>height||height>width*2;}
export function generatedCoverPath(cache:string,path:string):boolean{return path===cache+COVER_LEGACY||path===cache+COVER_PREVIOUS;}
