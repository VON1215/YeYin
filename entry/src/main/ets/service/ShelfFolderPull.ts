// Observe actual window-relative touch events on the scrollable node, without
// competing with its built-in vertical Pan recognizer.
export class ShelfFolderPull {
  private pointer:number=-1;
  private startedAt:number=0;
  private x:number=0;
  private y:number=0;
  private lastY:number=0;
  private lastAt:number=0;
  private peakY:number=0;
  private velocity:number=0;
  active:boolean=false;
  down(allowed:boolean,atTop:boolean,id:number,x:number,y:number,now:number):void {
    this.reset();if(!allowed||!atTop||id<0||!Number.isFinite(x)||!Number.isFinite(y)){return;}
    this.pointer=id;this.x=x;this.y=y;this.lastY=y;this.peakY=y;this.lastAt=now;this.startedAt=now;
  }
  id():number{return this.pointer;}
  dx(x:number):number{return x-this.x;}
  dy(y:number):number{return y-this.y;}
  move(id:number,x:number,y:number,now:number,allowed:boolean):boolean {
    if(this.pointer<0||id!==this.pointer||!allowed||!Number.isFinite(x)||!Number.isFinite(y)){this.reset();return false;}
    const dx=this.dx(x),dy=this.dy(y);
    if(!this.active){
      if(now-this.startedAt>=450||(Math.max(Math.abs(dx),Math.abs(dy))>=8&&(dy<=0||Math.abs(dx)>=dy/1.2))){this.reset();return false;}
      if(dy<8||dy<=Math.abs(dx)*1.2){return false;}
      this.active=true;
    }
    const dt=now-this.lastAt;if(dt>0&&y!==this.lastY){this.velocity=(y-this.lastY)*1000/dt;this.lastAt=now;this.lastY=y;}
    this.peakY=Math.max(this.peakY,y);return true;
  }
  release(id:number,x:number,y:number,now:number,height:number,allowed:boolean):boolean {
    if(!this.active||id!==this.pointer||!allowed||!Number.isFinite(x)||!Number.isFinite(y)){return false;}
    const dt=now-this.lastAt;
    const speed=dt>120?0:(dt>0&&Math.abs(y-this.lastY)>1?(y-this.lastY)*1000/dt:this.velocity);
    return this.peakY-y<24&&shelfFolderPullDismiss(this.dx(x),this.dy(y),speed,height);
  }
  reset():void {this.pointer=-1;this.active=false;this.velocity=0;}
}
export function shelfFolderAtTop(offset:number):boolean{return Number.isFinite(offset)&&Math.abs(offset)<=1;}
export function shelfFolderPullDistance(dy:number,height:number):number{
  return Number.isFinite(dy)&&height>0?Math.min(height,Math.max(0,dy)*0.92):0;
}
export function shelfFolderPullOpacity(distance:number,height:number):number{
  return height>0?Math.max(0,1-distance/height):1;
}
export function shelfFolderPullDismiss(dx:number,dy:number,velocityY:number,height:number):boolean{
  if(!Number.isFinite(dx)||!Number.isFinite(dy)||height<=0||dy<=Math.abs(dx)*1.2||dy<=0||velocityY< -120){return false;}
  const threshold=Math.min(124,Math.max(76,height*0.18));
  return dy>=threshold||(dy>=48&&velocityY>=850);
}
