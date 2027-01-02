/** Native ListItem drives the gesture; these functions define the white
 * circle emerging from the card, stretching a curved neck before separation. */
export function detachedSwipeProgress(offset: number): number {
  if (!Number.isFinite(offset)) { return 0; }
  return Math.min(1, Math.max(0, -offset / 72));
}
export function detachedSwipeScale(progress: number): number { return 0.86 + 0.14 * progress; }
/** Cubic Hermite interpolation joins each phase with matching velocities. */
function swipeHermite(t: number, from: number, to: number, fromSlope: number, toSlope: number, span: number): number {
  const t2=t*t;
  const t3=t2*t;
  return (2*t3-3*t2+1)*from+(t3-2*t2+t)*span*fromSlope+
    (-2*t3+3*t2)*to+(t3-t2)*span*toSlope;
}
export function detachedSwipeShift(progress: number): number {
  const start=1/3;
  const half=0.50;
  const release=0.67;
  const hidden=-36-22*detachedSwipeScale(progress)-0.5;
  if(progress>=1){return 0;}
  if(progress<=start){return hidden;}
  if(progress<half){
    const t=(progress-start)/(half-start);
    const initial=-36-22*detachedSwipeScale(start)-0.5;
    return swipeHermite(t,initial,-36,-22*0.14,180,half-start);
  }
  const releasedShift=-44*(1-release)+3;
  if(progress<release){
    const t=(progress-half)/(release-half);
    return swipeHermite(t,-36,releasedShift,180,35,release-half);
  }
  // After early separation keep a single smooth follow-through. The native
  // ListItem spring alone provides the final recoil; a second spatial
  // overshoot here makes the circle bounce twice.
  const t=(progress-release)/(1-release);
  return swipeHermite(t,releasedShift,0,35,-22*0.14,1-release);
}
function px(value:number,density:number): number { return Math.round(value*density*100)/100; }
export function liquidBridgePath(progress:number,height:number,corner:number,density:number):string {
  if(![progress,height,corner,density].every((number:number):boolean=>Number.isFinite(number))||height<44||density<=0||progress<=0.36||progress>=0.67){return '';}
  const remain=Math.max(0,Math.min(1,(0.67-progress)/0.31));
  const radius=22*detachedSwipeScale(progress);
  const center=36+detachedSwipeShift(progress);
  const cy=height/2;
  const taper=Math.min(1,(0.67-progress)/0.07);
  const neck=Math.sqrt(remain)*taper;
  const baseHalf=Math.min(16,Math.max(4,cy-corner))*neck;
  const circleHalf=radius*0.58*neck;
  const join=center-Math.sqrt(Math.max(0,radius*radius-circleHalf*circleHalf))+1.1;
  if(join<=0){return '';}
  const waist=Math.min(baseHalf,circleHalf)*0.58;
  const x1=px(join*0.35,density),x2=px(join*0.57,density),x3=px(join*0.76,density),x4=px(join,density);
  const y0=px(cy-baseHalf,density),y1=px(cy-waist,density),y2=px(cy-circleHalf,density);
  const y3=px(cy+circleHalf,density),y4=px(cy+waist,density),y5=px(cy+baseHalf,density);
  return 'M 0 '+y0+' C '+x1+' '+y0+' '+x1+' '+y1+' '+x2+' '+y1+
    ' C '+x3+' '+y1+' '+x3+' '+y2+' '+x4+' '+y2+' L '+x4+' '+y3+
    ' C '+x3+' '+y3+' '+x3+' '+y4+' '+x2+' '+y4+
    ' C '+x1+' '+y4+' '+x1+' '+y5+' 0 '+y5+' Z';
}
