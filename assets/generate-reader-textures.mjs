// Four original procedural tiles. The first two user-provided portrait assets
// are not generated; keep their legacy seed slots for reproducibility.
// Run from repo: node assets/generate-reader-textures.mjs
import { deflateSync } from 'node:zlib';
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve, dirname } from 'node:path';

export const TILE = 256;
export const BASES = Object.freeze({
  linen: '#efe9da', grain: '#e9e4d8', fiber: '#f2eee5',
  wave: '#e4ebea', plaid: '#e9e2d5', leaf: '#e8edde',
});
export const PROCEDURAL_TEXTURE_NAMES = Object.freeze(['fiber','wave','plaid','leaf']);
const TAU=2*Math.PI;
const smooth=x=>x*x*(3-2*x);
const rgb=hex=>[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16));
const clip=x=>Math.max(0,Math.min(255,Math.round(x)));
// Legacy seeded .NET Random algorithm matches original approved procedural contact sheet.
function seeded(seed){
 const m=2147483647,a=new Int32Array(56);let mj=161803398-Math.abs(seed),mk=1;
 a[55]=mj;
 for(let i=1;i<55;i++){const ii=(21*i)%55;a[ii]=mk;mk=mj-mk;if(mk<0)mk+=m;mj=a[ii];}
 for(let k=1;k<5;k++)for(let i=1;i<56;i++){a[i]-=a[1+(i+30)%55];if(a[i]<0)a[i]+=m;}
 let i=0,j=21;return()=>{if(++i>=56)i=1;if(++j>=56)j=1;let x=a[i]-a[j];if(x===m)x--;if(x<0)x+=m;a[i]=x;return x/m;};
}
function grid(r,w,h){return {w,h,data:Float64Array.from({length:w*h},()=>2*r()-1)};}
function noise(a,x,y){
 const xx=x*a.w/TILE,yy=y*a.h/TILE,i=Math.floor(xx),j=Math.floor(yy),u=smooth(xx-i),v=smooth(yy-j);
 const at=(p,q)=>a.data[((q%a.h+a.h)%a.h)*a.w+(p%a.w+a.w)%a.w];
 return (at(i,j)*(1-u)+at(i+1,j)*u)*(1-v)+(at(i,j+1)*(1-u)+at(i+1,j+1)*u)*v;
}
export function makeTexture(name){
 const k=Object.keys(BASES).indexOf(name);if(k<0)throw new Error('Unknown paper texture '+name);
 const r=seeded(7129+k*1777),coarse=grid(r,7,7),mid=grid(r,26,26),fine=grid(r,112,112),vertical=grid(r,96,9),horizontal=grid(r,9,96),cloud=grid(r,12,13);
 const base=rgb(BASES[name]),t=TAU/TILE,z=new Float64Array(TILE*TILE);let sum=0;
 for(let y=0;y<TILE;y++)for(let x=0;x<TILE;x++){
  const a=noise(coarse,x,y),b=noise(mid,x,y),c=noise(fine,x,y),v=noise(vertical,x,y),h=noise(horizontal,x,y),d=noise(cloud,x,y);let q=0;
  switch(k){
   case 0:q=1*a+1.7*c+2.3*v+1.7*h+.5*Math.sin(40*t*x+1.1*d)+.5*Math.sin(40*t*y+1.3*d);break;
   case 1:q=1.4*a+2.4*b+3*c+1.3*(Math.pow(Math.max(0,-c),3)-.1);break;
   case 2:q=1.1*a+1.3*c+3.2*noise(horizontal,x+3*Math.sin(t*y),y)+2*noise(vertical,x,y+2*Math.sin(t*x));break;
   case 3:q=1.4*a+1.5*b+1.2*c+1.8*Math.sin(t*(3*y+x)+1.9*a)+.6*Math.sin(t*(8*y-2*x)+1.2*d);break;
   case 4:q=1.2*a+1.1*c+1.5*v+1.5*h+1.4*Math.sin(t*12*x+.8*a)+1.4*Math.sin(t*12*y+.8*d);break;
   case 5:q=2.1*a+1.4*b+1.5*c+2*noise(horizontal,x+4*Math.sin(2*t*y),y)+1.1*Math.sin(t*(x+4*y)+1.8*d);break;
  }
  z[y*TILE+x]=q;sum+=q;
 }
 sum/=z.length;const data=Buffer.alloc(z.length*3);
 for(let i=0;i<z.length;i++){const q=Math.max(-8,Math.min(8,z[i]-sum));for(let c=0;c<3;c++)data[i*3+c]=clip(base[c]+q);}
 return data;
}
function crc32(bytes) {
  let crc=0xffffffff;
  for(const byte of bytes){crc^=byte;for(let bit=0;bit<8;bit++)crc=(crc>>>1)^((-(crc&1))&0xedb88320);}
  return (crc^0xffffffff)>>>0;
}
function chunk(name,data) {
  const type=Buffer.from(name,'ascii'), body=Buffer.concat([type,data]), result=Buffer.alloc(body.length+8);
  result.writeUInt32BE(data.length,0); body.copy(result,4); result.writeUInt32BE(crc32(body),body.length+4); return result;
}
export function rgbPng(data,width,height){
  if(data.length!==width*height*3)throw new Error('RGB length mismatch');
  const header=Buffer.alloc(13); header.writeUInt32BE(width,0); header.writeUInt32BE(height,4); header[8]=8; header[9]=2;
  const row=width*3+1, scanlines=Buffer.alloc(row*height);
  for(let y=0;y<height;y++)data.copy(scanlines,y*row+1,y*width*3,(y+1)*width*3);
  return Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',header),chunk('IDAT',deflateSync(scanlines,{level:9})),chunk('IEND',Buffer.alloc(0))]);
}
export function textureContactSheet() {
  const w=TILE*2,h=TILE*2,canvas=Buffer.alloc(w*h*3);
  PROCEDURAL_TEXTURE_NAMES.forEach((name,index)=>{
    const t=makeTexture(name),sx=(index%2)*TILE,sy=Math.floor(index/2)*TILE;
    for(let y=0;y<TILE;y++)t.copy(canvas,((sy+y)*w+sx)*3,y*TILE*3,(y+1)*TILE*3);
  });
  return rgbPng(canvas,w,h);
}
if(process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const media=resolve(dirname(fileURLToPath(import.meta.url)),'../entry/src/main/resources/base/media');
  for(const name of PROCEDURAL_TEXTURE_NAMES){
    const path=resolve(media,'reader_texture_'+name+'.png');
    const png=rgbPng(makeTexture(name),TILE,TILE);
    writeFileSync(path,png); console.log(name,png.length,'bytes');
  }
  if(process.argv.length===3){writeFileSync(resolve(process.argv[2]),textureContactSheet());}
}
