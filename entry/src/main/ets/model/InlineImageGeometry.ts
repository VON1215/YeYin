/** Geometry is independent of book pagination. Only the selected local image is decoded. */
export class InlineImageGeometry {
  width:number=1;height:number=1;decodeWidth:number=1;decodeHeight:number=1;
  panX:number=0;panY:number=0;
}
export function inlineImageGeometry(viewWidth:number,viewHeight:number,ratio:number,density:number):InlineImageGeometry {
  const result=new InlineImageGeometry();
  if(!Number.isFinite(viewWidth)||!Number.isFinite(viewHeight)||viewWidth<=0||viewHeight<=0||!Number.isFinite(ratio)||ratio<=0)return result;
  const fittedWidth=Math.min(viewWidth,viewHeight/ratio);
  result.width=fittedWidth*2;
  result.height=result.width*ratio;
  result.panX=Math.max(0,(result.width-viewWidth)/2);
  result.panY=Math.max(0,(result.height-viewHeight)/2);
  const px=Number.isFinite(density)?Math.max(1,Math.min(8,density)):1;
  const w=result.width*px,h=result.height*px;
  const factor=Math.min(1,4096/Math.max(w,h),Math.sqrt(8000000/Math.max(1,w*h)));
  result.decodeWidth=Math.max(1,Math.floor(w*factor));result.decodeHeight=Math.max(1,Math.floor(h*factor));
  return result;
}
export function inlineImagePan(value:number,limit:number):number {
  return Number.isFinite(value)&&Number.isFinite(limit)?Math.max(-limit,Math.min(limit,value)):0;
}
