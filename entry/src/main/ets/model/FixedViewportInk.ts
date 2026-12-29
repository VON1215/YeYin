export const FIXED_VIEWPORT_SCALE:number=0.075;
export const FIXED_VIEWPORT_MAX_WIDTH:number=512;
export const FIXED_VIEWPORT_MAX_HEIGHT:number=1024;
export class FixedViewportInkPair {
  status:string='';
  navigation:string='';
}
function linear(value:number):number {
  const v=Math.max(0,Math.min(255,value))/255;
  return v<=0.04045?v/12.92:Math.pow((v+0.055)/1.055,2.4);
}
function sampledLuminance(bytes:Uint8Array,width:number,height:number,y0:number,y1:number,top:boolean,base:number):number{
  let sum=0,count=0;
  for(let y=Math.max(0,y0);y<Math.min(height,y1);y++){
    for(let x=0;x<width;x++){
      // Exclude the camera/notch in the centre of the status bar; sample
      // the actual indicator's centre at the bottom.
      const relative=(x+0.5)/width;
      if(top?(relative>0.36&&relative<0.64):(relative<0.3||relative>0.7))continue;
      const i=(y*width+x)*4;
      // The native readPixels area reports BGRA; missing/sparse translucent
      // render surfaces fall back to the actual fixed-page backing.
      sum+=bytes[i+3]<224?base:0.2126*linear(bytes[i+2])+0.7152*linear(bytes[i+1])+0.0722*linear(bytes[i]);
      count++;
    }
  }
  return count>0?sum/count:base;
}
function contrastInk(luminance:number,previous:string):string{
  // A small Schmitt band prevents repeated palette writes when a near-mid
  // image scrolls by. Outside it choose the greater black/white contrast.
  const crossover=previous==='#FFFFFF'?0.195:previous==='#000000'?0.164:0.179;
  return luminance>=crossover?'#000000':'#FFFFFF';
}
export function fixedViewportInk(bytes:Uint8Array,width:number,height:number,topFraction:number,bottomFraction:number,
  comic:boolean,previousStatus:string='',previousNavigation:string=''):FixedViewportInkPair{
  const result=new FixedViewportInkPair();
  const fallback=comic?'#FFFFFF':'#000000',base=comic?linear(17):1;
  result.status=fallback;result.navigation=fallback;
  if(!Number.isSafeInteger(width)||!Number.isSafeInteger(height)||width<8||height<8||
    width>FIXED_VIEWPORT_MAX_WIDTH||height>FIXED_VIEWPORT_MAX_HEIGHT||bytes.byteLength!==width*height*4)return result;
  const top=Math.max(1,Math.min(Math.ceil(height*0.15),Math.round(height*topFraction)));
  const bottom=Math.max(1,Math.min(Math.ceil(height*0.15),Math.round(height*bottomFraction)));
  result.status=contrastInk(sampledLuminance(bytes,width,height,0,top,true,base),previousStatus);
  result.navigation=contrastInk(sampledLuminance(bytes,width,height,height-bottom,height,false,base),previousNavigation);
  return result;
}
