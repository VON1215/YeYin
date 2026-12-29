// Deterministic original blue paper texture. No input/reference image or network.
// Usage: node tests/generate-txt-blue-paper.mjs
import {writeFileSync} from 'node:fs';
import {deflateSync} from 'node:zlib';
const w=512,h=742,total=w*h;
let seed=0x54a91d73;
function random(){seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;return (seed>>>0)/4294967296;}
const fiber=new Float32Array(total);
for(let i=0;i<total;i++)fiber[i]=random()*2-1;
const horizontal=new Float32Array(total), softened=new Float32Array(total);
const weights=[1,2,3,4,3,2,1],radius=3,weightSum=16;
for(let y=0;y<h;y++)for(let x=0;x<w;x++){let v=0;for(let k=-radius;k<=radius;k++)v+=weights[k+radius]*fiber[y*w+Math.max(0,Math.min(w-1,x+k))];horizontal[y*w+x]=v/weightSum;}
for(let y=0;y<h;y++)for(let x=0;x<w;x++){let v=0;for(let k=-radius;k<=radius;k++)v+=weights[k+radius]*horizontal[Math.max(0,Math.min(h-1,y+k))*w+x];softened[y*w+x]=v/weightSum;}
const raw=Buffer.alloc((w*3+1)*h);
for(let y=0;y<h;y++)for(let x=0;x<w;x++){
 const i=y*w+x,j=y*(w*3+1)+1+x*3;
 const grain=fiber[i]*3.6+softened[i]*11;
 const color=[71,125,173];
 for(let c=0;c<3;c++)raw[j+c]=Math.max(0,Math.min(255,Math.round(color[c]+grain+(random()-.5)*.7)));
}
function crc32(b){let crc=0xffffffff;for(const v of b){crc^=v;for(let i=0;i<8;i++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);}return (crc^0xffffffff)>>>0;}
function chunk(name,data){const type=Buffer.from(name),size=Buffer.alloc(4),crc=Buffer.alloc(4);size.writeUInt32BE(data.length);crc.writeUInt32BE(crc32(Buffer.concat([type,data])));return Buffer.concat([size,type,data,crc]);}
const header=Buffer.alloc(13);header.writeUInt32BE(w);header.writeUInt32BE(h,4);header[8]=8;header[9]=2;
const file=Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',header),chunk('IDAT',deflateSync(raw,{level:9})),chunk('IEND',Buffer.alloc(0))]);
writeFileSync(new URL('../entry/src/main/resources/base/media/book_txt_blue_paper_v2.png',import.meta.url),file);
