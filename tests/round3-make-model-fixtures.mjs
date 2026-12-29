// Public/original test data only. Never searches user folders or reads books/configuration.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
const target=process.argv[2];
if(!target) throw new Error('usage: node tests/round3-make-model-fixtures.mjs <output-directory> [official-model-directory]');
fs.mkdirSync(target,{recursive:true});
const table=Array.from({length:256},(_,i)=>{let c=i;for(let k=0;k<8;k++)c=(c&1)?0xedb88320^(c>>>1):c>>>1;return c>>>0;});
function crc(data){let c=0xffffffff;for(const b of data)c=table[(c^b)&255]^(c>>>8);return (c^0xffffffff)>>>0;}
function zip(name,items){
 const fd=fs.openSync(path.join(target,name),'w');const directory=[];let offset=0;
 try{for(const item of items){const raw=item.data??fs.readFileSync(item.path);const packed=item.stored?raw:zlib.deflateRawSync(raw);const n=Buffer.from(item.name);const h=Buffer.alloc(30);const c=crc(raw);const size=item.declared??raw.length;
 h.writeUInt32LE(0x04034b50);h.writeUInt16LE(20,4);h.writeUInt16LE(item.stored?0:8,8);h.writeUInt32LE(c,14);h.writeUInt32LE(packed.length,18);h.writeUInt32LE(size,22);h.writeUInt16LE(n.length,26);
 for(const b of [h,n,packed])fs.writeSync(fd,b);
 const d=Buffer.alloc(46);d.writeUInt32LE(0x02014b50);d.writeUInt16LE(20,4);d.writeUInt16LE(20,6);d.writeUInt16LE(item.stored?0:8,10);d.writeUInt32LE(c,16);d.writeUInt32LE(packed.length,20);d.writeUInt32LE(size,24);d.writeUInt16LE(n.length,28);d.writeUInt32LE(offset,42);directory.push(d,n);offset+=h.length+n.length+packed.length;
 }const body=Buffer.concat(directory);const end=Buffer.alloc(22);end.writeUInt32LE(0x06054b50);end.writeUInt16LE(items.length,8);end.writeUInt16LE(items.length,10);end.writeUInt32LE(body.length,12);end.writeUInt32LE(offset,16);fs.writeSync(fd,body);fs.writeSync(fd,end);}finally{fs.closeSync(fd);}
}
const original=Buffer.alloc(270000);for(let i=0;i<original.length;i++)original[i]=i%251;
for(const stored of [false,true])zip(stored?'stored.zip':'deflated.zip',[{name:'test/model.onnx',data:original,stored},{name:'test/tokens.txt',data:Buffer.from('a 1\nb 2\n'),stored}]);
zip('false-size.zip',[{name:'model.onnx',data:Buffer.alloc(2000000,65),declared:1},{name:'tokens.txt',data:Buffer.from('a 1')}]);
zip('traversal.zip',[{name:'../model.onnx',data:Buffer.from('original')},{name:'tokens.txt',data:Buffer.from('a 1')}]);
const source=process.argv[3];
if(source){const files=[];function walk(dir){for(const e of fs.readdirSync(dir,{withFileTypes:true})){const p=path.join(dir,e.name);if(e.isDirectory())walk(p);else if(e.isFile())files.push({name:path.basename(source)+'/'+path.relative(source,p).replaceAll('\\','/'),path:p});else throw new Error('links not supported');}}walk(source);zip('official-model.zip',files);}
console.log('Created Round3 fixtures in '+target);
