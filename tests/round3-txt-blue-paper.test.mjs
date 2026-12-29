import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {inflateSync} from 'node:zlib';
import {txtCoverStyle,txtCoverTitleLayout,isDefaultTxtCover} from '../entry/src/main/ets/model/TxtCovers.ts';
const component=fs.readFileSync(new URL('../entry/src/main/ets/components/TxtCover.ets',import.meta.url),'utf8');
const index=fs.readFileSync(new URL('../entry/src/main/ets/pages/Index.ets',import.meta.url),'utf8');
const media=new URL('../entry/src/main/resources/base/media/',import.meta.url);
test('TXT cover uses an original medium blue paper texture and symmetric small upper title',()=>{
 const style=txtCoverStyle(), full=txtCoverTitleLayout(false),mini=txtCoverTitleLayout(true);
 assert.equal(style.asset,'book_txt_blue_paper_v2.png');
 assert.equal(style.background,'#477DAD');
 assert.equal(style.ink,'#FFFFFF');
 assert.equal(full.top,26);assert.equal(full.left,full.right);
 assert.equal(full.left,mini.left);assert.equal(mini.top,26);
 assert.equal(full.fontSize,10);assert.equal(full.lineHeight,13);
 assert.equal(full.maxLines,2);assert.equal(mini.fontSize,5.5);assert.equal(mini.maxLines,2);
 assert.ok(full.markerFontSize<=8&&mini.markerFontSize<full.markerFontSize);
 assert.equal(full.markerLeft*2+full.markerWidth,100);
 assert.match(component,/Image\(\$r\('app\.media\.book_txt_blue_paper_v2'\)\)/);
 assert.match(component,/\.textAlign\(TextAlign.Center\)/);
 assert.match(component,/\.position\(\{ x: this\.layout\(\)\.left \+ '%', y: this\.layout\(\)\.top \+ '%' \}\)/);
 assert.doesNotMatch(component,/minFontSize|maxFontSize|book_cloth_blue|\.layoutWeight\(1\)\.height\(this\.layout\(\)\.ruleHeight\)/);
 assert.equal((component.match(/Text\('~'\)/g)||[]).length,2);
 assert.match(component,/Text\('TXT'\)[\s\S]*?\.fontFamily\('serif'\)/);
 assert.match(index,/\.borderRadius\(!selectable \? RECENT_SHELF_COVER_RADIUS : \(isDefaultTxtCover\(book\.format, book\.cover, book\.folderUri\) \? 2 : 6\)\)\.clip\(true\)/);
 assert.match(index,/\.borderRadius\(RECENT_SHELF_COVER_RADIUS\)\.clip\(true\)/);
 assert.equal(isDefaultTxtCover('epub','',''),false);assert.equal(isDefaultTxtCover('txt','real.png',''),false);
});
test('blue paper asset is restrained non-directional original grain with no hard spine or stripes',()=>{
 const png=fs.readFileSync(new URL('book_txt_blue_paper_v2.png',media));
 assert.deepEqual([...png.subarray(0,8)],[137,80,78,71,13,10,26,10]);
 const width=png.readUInt32BE(16),height=png.readUInt32BE(20);assert.deepEqual([width,height],[512,742]);
 assert.equal(png[25],2); // RGB
 const buffers=[];for(let o=8;o<png.length;){const n=png.readUInt32BE(o),type=png.toString('ascii',o+4,o+8);if(type==='IDAT')buffers.push(png.subarray(o+8,o+8+n));o+=n+12;}
 const raw=inflateSync(Buffer.concat(buffers));const rowWidth=1+3*width;
 const rgb=[0,0,0],sums=Array(width).fill(0),rowSums=[];let sq=0,dx=0,dy=0,min=255,max=0;
 for(let y=0;y<height;y++){assert.equal(raw[y*rowWidth],0);let row=0;for(let x=0;x<width;x++){const n=y*rowWidth+1+x*3;for(let c=0;c<3;c++)rgb[c]+=raw[n+c];const g=raw[n+1];row+=g;sums[x]+=g;sq+=g*g;min=Math.min(min,g);max=Math.max(max,g);if(x)dx+=Math.abs(g-raw[n-2]);if(y)dy+=Math.abs(g-raw[n+1-rowWidth]);}rowSums.push(row/width);}
 const count=width*height,mean=rgb.map(v=>v/count);
 assert.ok(mean.every((v,i)=>Math.abs(v-[71,125,173][i])<1.5));
 const std=Math.sqrt(sq/count-mean[1]*mean[1]);assert.ok(std>1.2&&std<5.5,'grain std '+std);
 assert.ok(max-min<27);
 const columns=sums.map(v=>v/height);
 assert.ok(Math.max(...columns)-Math.min(...columns)<2.5,'no hard spine or vertical bars');
 assert.ok(Math.max(...rowSums)-Math.min(...rowSums)<2.5,'no horizontal bands');
 assert.ok(Math.abs(dx/((width-1)*height)-dy/(width*(height-1)))<.2,'isotropic micrograin');
});
