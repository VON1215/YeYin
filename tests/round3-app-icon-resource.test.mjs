import {test} from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import {inflateSync} from 'node:zlib';
const app='AppScope/resources/base/media/',entry='entry/src/main/resources/base/media/';
function png(path){const bytes=fs.readFileSync(path);assert.equal(bytes.subarray(0,8).toString('hex'),'89504e470d0a1a0a');const width=bytes.readUInt32BE(16),height=bytes.readUInt32BE(20),depth=bytes[24],type=bytes[25],channels=type===6?4:type===2?3:0;assert.equal(depth,8);assert.ok(channels);
 let compressed=[];for(let i=8;i<bytes.length;){const len=bytes.readUInt32BE(i),tag=bytes.subarray(i+4,i+8).toString();if(tag==='IDAT')compressed.push(bytes.subarray(i+8,i+8+len));i+=12+len}
 const filtered=inflateSync(Buffer.concat(compressed)),stride=width*channels,data=Buffer.alloc(stride*height);
 function paeth(a,b,c){const p=a+b-c,pa=Math.abs(p-a),pb=Math.abs(p-b),pc=Math.abs(p-c);return pa<=pb&&pa<=pc?a:pb<=pc?b:c}
 for(let y=0;y<height;y++){const filter=filtered[y*(stride+1)];for(let x=0;x<stride;x++){const a=x>=channels?data[y*stride+x-channels]:0,b=y?data[(y-1)*stride+x]:0,c=y&&x>=channels?data[(y-1)*stride+x-channels]:0;const delta=[0,a,b,Math.floor((a+b)/2),paeth(a,b,c)][filter];assert.notEqual(delta,undefined);data[y*stride+x]=(filtered[y*(stride+1)+x+1]+delta)&255}}
 return {width,height,channels,pixel:(x,y)=>data.subarray((y*width+x)*channels,(y*width+x+1)*channels),alpha:(x,y)=>channels===4?data[(y*width+x)*channels+3]:255,data,bytes};
}
test('HarmonyOS app and ability share original 1024px opaque square background and transparent foreground layer, no baked rounded outer corners',()=>{
 for(const name of ['background.png','foreground.png'])assert.deepEqual(fs.readFileSync(app+name),fs.readFileSync(entry+name));
 const background=png(app+'background.png'),foreground=png(app+'foreground.png');
 for(const p of [background,foreground])assert.deepEqual([p.width,p.height],[1024,1024]);
 assert.equal(background.channels,3);assert.equal(foreground.channels,4);
 for(const [x,y] of [[0,0],[1023,0],[0,1023],[1023,1023],[512,30]]){assert.equal(background.alpha(x,y),255);assert.equal(foreground.alpha(x,y),0);}
 assert.ok(background.pixel(512,0)[0]>background.pixel(512,1023)[0],'top-to-bottom gradient');
 assert.equal(foreground.alpha(300,400),255);assert.equal(foreground.alpha(700,500),255);
 const waveform=foreground.pixel(701,503);assert.ok(waveform[2]>waveform[0]&&waveform[3]===255);
 for(const base of [app,entry])assert.deepEqual(JSON.parse(fs.readFileSync(base+'layered_image.json'))['layered-image'],{background:'$media:background',foreground:'$media:foreground'});
});
test('launcher, start-window and About consume the same production assets; original vector/path generator is retained',()=>{
 const appConfig=JSON.parse(fs.readFileSync('AppScope/app.json5','utf8'));assert.equal(appConfig.app.icon,'$media:layered_image');
 const module=fs.readFileSync('entry/src/main/module.json5','utf8');assert.match(module,/"icon": "\$media:layered_image"/);assert.match(module,/"startWindowIcon": "\$media:startIcon"/);
 const start=png(entry+'startIcon.png');assert.deepEqual([start.width,start.height],[152,152]);
 const about=fs.readFileSync('entry/src/main/ets/pages/About.ets','utf8');assert.match(about,/app.media.layered_image/);assert.match(about,/app.media.background/);assert.match(about,/app.media.foreground/);
 const generator=fs.readFileSync('assets/generate-yueting-icon.py','utf8');assert.match(generator,/No external artwork or fonts|no external artwork or fonts/);
});
