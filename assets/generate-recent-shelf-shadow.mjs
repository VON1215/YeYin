import fs from 'node:fs';
import zlib from 'node:zlib';
import {fileURLToPath} from 'node:url';
// Original continuous analytic shadow, no external input or reference pixels.
// Sample normalized x/y and rasterize one straight-alpha black RGBA mask.
export const SHADOW_WIDTH=512, SHADOW_HEIGHT=128;
const clamp=v=>Math.max(0,Math.min(1,v));
const smooth=v=>{v=clamp(v);return v*v*(3-2*v);};
const stops=[[0,.45],[.20,.332],[.40,.215],[.60,.121],[.80,.038],[1,0]];
export function shelfShadowAlpha(x,y){
  y=clamp(y);let i=1;while(stops[i][0]<y)i++;
  const [a,p]=stops[i-1],[b,q]=stops[i];
  const depth=p+(q-p)*(y-a)/(b-a);
  // Keep a broad, nearly flat shadow through the tail; fade chiefly in depth.
  const edge=.99-.09*y, feather=.29-.16*y, plateau=edge-feather;
  return depth*smooth((edge-Math.abs(x))/(edge-plateau));
}
function crc32(buf){let c=0xffffffff;for(const b of buf){c^=b;for(let j=0;j<8;j++)c=(c>>>1)^((c&1)?0xedb88320:0);}return (c^0xffffffff)>>>0;}
function chunk(type,data){const t=Buffer.from(type),length=Buffer.alloc(4),crc=Buffer.alloc(4);length.writeUInt32BE(data.length);crc.writeUInt32BE(crc32(Buffer.concat([t,data])));return Buffer.concat([length,t,data,crc]);}
export function renderShelfShadow(){
 const head=Buffer.alloc(13);head.writeUInt32BE(SHADOW_WIDTH,0);head.writeUInt32BE(SHADOW_HEIGHT,4);head[8]=8;head[9]=6;
 const bytes=Buffer.alloc(SHADOW_HEIGHT*(1+SHADOW_WIDTH*4));
 for(let y=0;y<SHADOW_HEIGHT;y++)for(let x=0;x<SHADOW_WIDTH;x++)bytes[y*(1+SHADOW_WIDTH*4)+1+x*4+3]=Math.round(255*shelfShadowAlpha(2*x/(SHADOW_WIDTH-1)-1,y/(SHADOW_HEIGHT-1)));
 return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',head),chunk('IDAT',zlib.deflateSync(bytes,{level:9})),chunk('IEND',Buffer.alloc(0))]);
}
if(process.argv[1]===fileURLToPath(import.meta.url))fs.writeFileSync(new URL('../entry/src/main/resources/base/media/recent_shelf_shadow.png',import.meta.url),renderShelfShadow());
