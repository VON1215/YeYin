export const SHELF_MODE_PREVIEW_HEIGHT: number = 116;
const PREVIEW_ART_WIDTH: number = 120;
export type ShelfPreviewKind = 'cover' | 'bar' | 'ledge' | 'shade';
export class ShelfPreviewShape {
  id: string = ''; kind: ShelfPreviewKind = 'cover'; x: number = 0; y: number = 0; width: number = 0; height: number = 0; tone: number = 0; z: number = 0;
}
function previewShape(out:ShelfPreviewShape[],kind:ShelfPreviewKind,x:number,y:number,width:number,height:number,tone:number=0,z:number=0):void {
  const item=new ShelfPreviewShape();item.id=kind+'-'+String(out.length);item.kind=kind;item.x=x;item.y=y;item.width=width;item.height=height;item.tone=tone;item.z=z;out.push(item);
}
function grid(out:ShelfPreviewShape[],columns:number,rows:number,top:number,coverWidth:number,gap:number,rowPitch:number):void {
  const coverHeight=coverWidth/0.69;const left=(PREVIEW_ART_WIDTH-(columns*coverWidth+(columns-1)*gap))/2;
  for(let row=0;row<rows;row++){for(let col=0;col<columns;col++){previewShape(out,'cover',left+col*(coverWidth+gap),top+row*rowPitch,coverWidth,coverHeight,(row+col)%3);}}
}
/** Original neutral, responsive vector preview. Only visual diagrams, never
 * reads book artwork or changes the real bookshelf modes. */
export class ShelfModePreviewLayout {
  width: number = 0; height: number = 0; shapes: ShelfPreviewShape[] = [];
}
export function shelfModePreviewLayout(mode:string,availableWidth:number):ShelfModePreviewLayout {
  const out:ShelfPreviewShape[]=[];
  if(mode==='list'){
    for(let row=0;row<3;row++){
      const y=5+row*36;previewShape(out,'cover',10,y,20,29,row%3);
      previewShape(out,'bar',43,y+7,row===1?38:32,4,0);
      previewShape(out,'bar',43,y+18,row===1?61:55,3,1);
    }
  }else if(mode==='simple'){grid(out,3,2,7,27,11,52);}
  else if(mode==='compact'){grid(out,4,2,12,21,9,51);}
  else{
    // Left-to-right 2/1/3/4, common bottom edge, front ranks remain distinct.
    const widths=[20,24,20,16.5];const ranks=[3,4,2,1];let x=(PREVIEW_ART_WIDTH-(20+24+20+16.5-1.5))/2;
    for(let i=0;i<4;i++){const height=widths[i]/0.73;previewShape(out,'cover',x,39-height,widths[i],height,i%3,ranks[i]);x+=widths[i]-.5;}
    previewShape(out,'ledge',11,39,98,3,0,5);previewShape(out,'shade',11,42,98,8,0,0);
    grid(out,3,1,66,27,11,0);
  }
  const available=Number.isFinite(availableWidth)&&availableWidth>0?availableWidth:PREVIEW_ART_WIDTH;
  const scale=Math.min(1,available/PREVIEW_ART_WIDTH);
  // The art is not symmetric inside the nominal reference canvas (especially
  // list bars and classic vertical landmarks). Normalize the actual outer box.
  let left=Number.POSITIVE_INFINITY,right=Number.NEGATIVE_INFINITY,top=Number.POSITIVE_INFINITY,bottom=Number.NEGATIVE_INFINITY;
  for(const item of out){left=Math.min(left,item.x);right=Math.max(right,item.x+item.width);top=Math.min(top,item.y);bottom=Math.max(bottom,item.y+item.height);}
  const layout=new ShelfModePreviewLayout();layout.width=(right-left)*scale;layout.height=(bottom-top)*scale;
  for(const item of out){item.x=(item.x-left)*scale;item.y=(item.y-top)*scale;item.width*=scale;item.height*=scale;}
  layout.shapes=out;return layout;
}
/** The actual card coordinates for tests/visual measurements. ArkUI centers
 * its intrinsic group with Alignment.Center, so no stale initial width offset
 * can remain in the rendered group after onAreaChange. */
export function shelfModePreviewShapes(mode:string,availableWidth:number):ShelfPreviewShape[] {
  const available=Number.isFinite(availableWidth)&&availableWidth>0?availableWidth:PREVIEW_ART_WIDTH;
  const layout=shelfModePreviewLayout(mode,available);const offsetX=(available-layout.width)/2;const offsetY=(SHELF_MODE_PREVIEW_HEIGHT-layout.height)/2;
  for(const item of layout.shapes){item.x+=offsetX;item.y+=offsetY;}
  return layout.shapes;
}
