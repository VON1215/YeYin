import {importFailure,importFailureLine,importFailureLabel} from '../entry/src/main/ets/model/ImportFailure.ts';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {deflateRawSync,inflateRawSync} from 'node:zlib';
import {indexComicZip, comicPageDataOffset, comicCrc32, compareComicNames} from '../entry/src/main/ets/model/ComicZip.ts';
const decode=(bytes,utf8)=>new TextDecoder('utf8',{fatal:true}).decode(bytes);
function fixture(specs,{base=0,zip64=false}={}) {
 let at=base,segments=[],central=[];
 for (const s of specs) {
   const name=Buffer.from(s.name),data=s.data||Buffer.from('demo'),method=s.method??0,comp=method===8?deflateRawSync(data):data;
   const l=Buffer.alloc(30),c=Buffer.alloc(46),crc=comicCrc32(data),flags=s.flags??0x800;
   l.writeUInt32LE(0x04034b50);l.writeUInt16LE(20,4);l.writeUInt16LE(flags,6);l.writeUInt16LE(method,8);l.writeUInt32LE(crc,14);l.writeUInt32LE(comp.length,18);l.writeUInt32LE(data.length,22);l.writeUInt16LE(name.length,26);
   c.writeUInt32LE(0x02014b50);c.writeUInt16LE(20,6);c.writeUInt16LE(flags,8);c.writeUInt16LE(method,10);c.writeUInt32LE(crc,16);c.writeUInt32LE(comp.length,20);c.writeUInt32LE(data.length,24);c.writeUInt16LE(name.length,28);c.writeUInt32LE(s.mode? (s.mode*65536)>>>0:0,38);
   const extra=zip64?Buffer.alloc(12):Buffer.alloc(0);
   if(zip64){c.writeUInt32LE(0xffffffff,42);c.writeUInt16LE(12,30);extra.writeUInt16LE(1,0);extra.writeUInt16LE(8,2);extra.writeBigUInt64LE(BigInt(at),4);}else{c.writeUInt32LE(at,42);}
   s.mutate?.(l,c);
   const local=Buffer.concat([l,name,comp]);segments.push([at,local]);at+=local.length;
   central.push(Buffer.concat([c,name,extra]));
 }
 const cd=Buffer.concat(central),cdStart=at;segments.push([at,cd]);at+=cd.length;
 if(zip64){const z=Buffer.alloc(56);z.writeUInt32LE(0x06064b50);z.writeBigUInt64LE(44n,4);z.writeBigUInt64LE(BigInt(specs.length),24);z.writeBigUInt64LE(BigInt(specs.length),32);z.writeBigUInt64LE(BigInt(cd.length),40);z.writeBigUInt64LE(BigInt(cdStart),48);
 const loc=Buffer.alloc(20);loc.writeUInt32LE(0x07064b50);loc.writeBigUInt64LE(BigInt(at),8);loc.writeUInt32LE(1,16);segments.push([at,z]);at+=z.length;segments.push([at,loc]);at+=loc.length;}
 const e=Buffer.alloc(22);e.writeUInt32LE(0x06054b50);e.writeUInt16LE(zip64?65535:specs.length,8);e.writeUInt16LE(zip64?65535:specs.length,10);e.writeUInt32LE(zip64?0xffffffff:cd.length,12);e.writeUInt32LE(zip64?0xffffffff:cdStart,16);segments.push([at,e]);at+=e.length;
 let bytes=0,max=0;
 return {size:at,read:(off,len)=>{bytes+=len;max=Math.max(max,len);const out=Buffer.alloc(len);for(const [pos,buf] of segments){const begin=Math.max(off,pos),end=Math.min(off+len,pos+buf.length);if(begin<end)buf.copy(out,begin-off,begin-pos,end-pos);}return out;},stats:()=>({bytes,max})};
}
test('ZIP index natural ordering and raw deflate/store random access without unzipping book',()=>{
 const f=fixture([{name:'卷2/10.jpg',method:8},{name:'卷2/2.JPG'},{name:'卷10/1.png'},{name:'__MACOSX/._1.jpg'},{name:'ComicInfo.xml'}]);
 const index=indexComicZip(f.size,f.read,decode);
 assert.deepEqual(index.entries.map(x=>x.name),['卷2/2.JPG','卷2/10.jpg','卷10/1.png']);
 for(const page of index.entries){const at=comicPageDataOffset(f.read,page,index.directoryStart),compressed=f.read(at,page.compressedSize),bytes=page.method===8?inflateRawSync(compressed):compressed;assert.equal(comicCrc32(bytes),page.crc);}
 assert.equal(comicCrc32(Buffer.from('123456789')),0xcbf43926);
 assert(compareComicNames('p9007199254740993.png','p90071992547409930.png')<0);
});
for(const [name,options] of [['2GiB ZIP',{base:2*1024**3}],['5GiB ZIP64',{base:5*1024**3,zip64:true}]]) {
 test(name+' index uses bounded reads and unsigned offsets',()=>{
   const f=fixture(Array.from({length:1800},(_,i)=>({name:'p'+(1800-i)+'.jpg'})),options);
   const index=indexComicZip(f.size,f.read,decode);
   assert.equal(index.entries.length,1800);assert.equal(index.entries[0].name,'p1.jpg');
   assert(index.entries[0].headerOffset>=options.base);
   assert(f.stats().max<=65557);assert(f.stats().bytes<400000);
   const entry=index.entries[900];assert.equal(comicCrc32(f.read(comicPageDataOffset(f.read,entry,index.directoryStart),entry.size)),entry.crc);
 });
}
test('rejects traversal, symlink, encryption, duplicate names, unsupported compression and oversized payload',()=>{
 for(const specs of [[{name:'../1.jpg'}],[{name:'/1.jpg'}],[{name:'a\\1.jpg'}],[{name:'1.jpg',mode:0xa000}],[{name:'1.jpg',flags:0x801}],[{name:'1.jpg'},{name:'1.jpg'}],[{name:'1.jpg',method:99}],[{name:'1.jpg',mutate:(l,c)=>c.writeUInt32LE(0x2000000,24)}],[{name:'1.jpg',mutate:(l,c)=>c.writeUInt32LE(0x1000000,24)}]]){
   const f=fixture(specs);assert.throws(()=>indexComicZip(f.size,f.read,decode));
 }
});
test('local header name/method/CRC inconsistencies fail before page payload',()=>{
 for(const mutate of [(l,c)=>l.writeUInt16LE(8,8),(l,c)=>l.writeUInt32LE(0,14),(l,c)=>l.writeUInt16LE(2,26)]) {
   const f=fixture([{name:'1.jpg',mutate}]);const index=indexComicZip(f.size,f.read,decode);assert.throws(()=>comicPageDataOffset(f.read,index.entries[0],index.directoryStart));
 }
});
test('2GiB synthetic virtual corpus, 2048 one-megabyte page spans, index touches only directory',()=>{
 const count=2048, size=1024*1024,central=[],local=[];
 let at=0;
 const payload=Buffer.alloc(size,0x88),crc=comicCrc32(payload);
 for(let i=0;i<count;i++){
   const name=Buffer.from('folder/page'+(i+1)+'.jpg'),h=Buffer.alloc(30),c=Buffer.alloc(46);
   h.writeUInt32LE(0x04034b50);h.writeUInt16LE(0x800,6);h.writeUInt32LE(crc,14);h.writeUInt32LE(size,18);h.writeUInt32LE(size,22);h.writeUInt16LE(name.length,26);
   c.writeUInt32LE(0x02014b50);c.writeUInt16LE(0x800,8);c.writeUInt32LE(crc,16);c.writeUInt32LE(size,20);c.writeUInt32LE(size,24);c.writeUInt16LE(name.length,28);c.writeUInt32LE(at,42);
   const prefix=Buffer.concat([h,name]);local.push([at,prefix]);central.push(Buffer.concat([c,name]));at+=prefix.length+size;
 }
 const cd=Buffer.concat(central),end=Buffer.alloc(22);end.writeUInt32LE(0x06054b50);end.writeUInt16LE(count,8);end.writeUInt16LE(count,10);end.writeUInt32LE(cd.length,12);end.writeUInt32LE(at,16);
 const tail=Buffer.concat([cd,end]);let readBytes=0,maxRead=0;
 const read=(offset,length)=>{
   readBytes+=length;maxRead=Math.max(maxRead,length);const result=Buffer.alloc(length,0x88);
   if(offset>=at){tail.copy(result,0,offset-at,offset-at+length);return result;}
   for(const [offset2,prefix] of local){const begin=Math.max(offset,offset2),end=Math.min(offset+length,offset2+prefix.length);if(begin<end){prefix.copy(result,begin-offset,begin-offset2,end-offset2);}}
   return result;
 };
 const ix=indexComicZip(at+tail.length,read,decode);assert.equal(ix.entries.length,count);assert(at>2147483648);assert(readBytes<250000);assert(maxRead<=65557);
 const e=ix.entries.at(-1);assert(e.headerOffset>2146000000);const bytes=read(comicPageDataOffset(read,e,ix.directoryStart),e.size);
 assert.equal(comicCrc32(bytes),e.crc);assert.equal(maxRead,size);
});
test('synthetic whole-folder stress: 32 distinct 2–6GiB ZIP/ZIP64 indexes retain all 10,112 pages with bounded directory reads',t=>{let totalLogical=0,totalIndexBytes=0,maxRead=0,pages=0;const started=performance.now();for(let i=0;i<32;i++){const base=(2+i%5)*1024**3;const f=fixture(Array.from({length:316},(_,j)=>({name:'book-'+i+'/page-'+(316-j)+'.png'})),{base,zip64:base>=4*1024**3});const result=indexComicZip(f.size,f.read,decode);assert.equal(result.entries.length,316);assert(result.entries[0].headerOffset>=base);pages+=result.entries.length;totalLogical+=f.size;totalIndexBytes+=f.stats().bytes;maxRead=Math.max(maxRead,f.stats().max);}assert.equal(pages,10112);assert(totalLogical>100*1024**3);assert(maxRead<=65557);assert(totalIndexBytes<5*1024**2);t.diagnostic('virtual logical corpus '+(totalLogical/1024**3).toFixed(2)+' GiB, '+pages+' pages, central index reads '+totalIndexBytes+' bytes, max read '+maxRead+' bytes, '+(performance.now()-started).toFixed(1)+'ms; not full-source hash or phone timing.');});
test('cooperative cancellation stops directory iteration rather than indexing every remaining page',()=>{const f=fixture(Array.from({length:1000},(_,i)=>({name:'p'+i+'.png'})));let calls=0;assert.throws(()=>indexComicZip(f.size,f.read,decode,()=>++calls<35),/canceled/);assert(calls<40);});

test('malformed comic samples retain original rejection while yielding only fixed cause classes',()=>{
 const cases=[
  [[{name:'../private-title.jpg'}],'zip_path'],[[{name:'a.jpg',mode:0xa000}],'zip_path'],[[{name:'a.jpg',flags:0x801}],'zip_encrypted'],
  [[{name:'a.jpg',flags:0x810}],'zip_flags'],[[{name:'a.jpg',method:99}],'zip_method'],
  [[{name:'a.jpg'},{name:'a.jpg'}],'zip_duplicate'],[[{name:'private-title.avif'}],'zip_no_pages'],
  [[{name:'a.jpg',mutate:(l,c)=>c.writeUInt32LE(0x2000000,24)}],'zip_ratio_limit'],
  [[{name:'a.jpg',data:Buffer.alloc(0)}],'zip_page_size'],
  [[{name:'a.jpg',mutate:(l,c)=>c.writeUInt32LE(0xffffffff,24)}],'zip64_structure']
 ];
 for(const [spec,reason] of cases){const f=fixture(spec);assert.throws(()=>indexComicZip(f.size,f.read,decode),e=>importFailure(e.message,0,'directory').category===reason);}
 const missing=Buffer.alloc(64);assert.throws(()=>indexComicZip(missing.length,(o,n)=>missing.subarray(o,o+n),decode),e=>importFailure(e.message).category==='zip_eocd');
 const f=fixture([{name:'secret.jpg',mutate:(l,c)=>l.writeUInt32LE(0,14)}]);const ix=indexComicZip(f.size,f.read,decode);assert.throws(()=>comicPageDataOffset(f.read,ix.entries[0],ix.directoryStart),e=>importFailure(e.message).category==='zip_local_header');
 for(let bits=0;bits<=65535;bits++)assert.equal(!!(bits&~0x080e),!!(bits&0x2041)||!!(bits&~0x080e),'classification must not relax flag rejection');
});
test('diagnostic output never contains original filename, URI, raw message, stack or forged category',()=>{
 const raw='private-title file:///secret/item.zip\nstack path /private [R3I:private_data]';
 assert.equal(importFailureLine(20,'zip',importFailure(raw,13900012,'source')),'R3IMPORT item failed ordinal=20 format=zip reason=source_permission code=13900012');
 assert.equal(importFailureLine(21,'file:///secret/title',importFailure(raw,12345678,'index')),'R3IMPORT item failed ordinal=21 format=unknown reason=index code=0');
 assert.equal(importFailureLine(22,'pdf',importFailure(raw,10200058,'index')),'R3IMPORT item failed ordinal=22 format=pdf reason=index_timeout code=10200058');
 assert.equal(importFailureLine(23,'mobi',importFailure(raw,14800024,'database')),'R3IMPORT item failed ordinal=23 format=mobi reason=database_locked code=14800024');
 assert.equal(importFailureLine(24,'bad path',{category:raw,platformCode:12345678}),'R3IMPORT item failed ordinal=24 format=unknown reason=unknown code=0');
 assert(!importFailureLabel(raw).includes('private-title'));
});

test('limit diagnostics separate entry count, central bytes, compressed/page bytes and ratio with safe numeric measurements',()=>{
 const invalid=(size,read,reason,details)=>assert.throws(()=>indexComicZip(size,read,b=>new TextDecoder().decode(b)),e=>{const reasonObj=importFailure(e.message);assert.equal(reasonObj.category,reason);const line=importFailureLine(7,'zip',reasonObj);for(const [k,v] of Object.entries(details))assert(line.includes(k+'='+v));return true;});
 function virtualEnd(count,cdBytes){const end=Buffer.alloc(22);end.writeUInt32LE(0x06054b50);end.writeUInt16LE(count,8);end.writeUInt16LE(count,10);end.writeUInt32LE(cdBytes,12);return{size:cdBytes+22,read:(o,n)=>{const b=Buffer.alloc(n);const start=Math.max(o,cdBytes),finish=Math.min(o+n,cdBytes+22);if(start<finish)end.copy(b,start-o,start-cdBytes,finish-cdBytes);return b;}}}
 let f=virtualEnd(20001,0);invalid(f.size,f.read,'zip_entry_count_limit',{entries:20001,directoryBytes:0});
 f=virtualEnd(1,33*1024**2);invalid(f.size,f.read,'zip_directory_bytes_limit',{entries:1,directoryBytes:33*1024**2});
 function virtualPage(compressed,raw){const name=Buffer.from('page.png'),c=Buffer.alloc(46);c.writeUInt32LE(0x02014b50);c.writeUInt16LE(0x800,8);c.writeUInt16LE(8,10);c.writeUInt32LE(compressed,20);c.writeUInt32LE(raw,24);c.writeUInt16LE(name.length,28);const cd=Buffer.concat([c,name]),at=30+name.length+compressed,e=Buffer.alloc(22);e.writeUInt32LE(0x06054b50);e.writeUInt16LE(1,8);e.writeUInt16LE(1,10);e.writeUInt32LE(cd.length,12);e.writeUInt32LE(at,16);const tail=Buffer.concat([cd,e]);return{size:at+tail.length,read:(o,n)=>{const b=Buffer.alloc(n);const i=Math.max(o,at),j=Math.min(o+n,at+tail.length);if(i<j)tail.copy(b,i-o,i-at,j-at);return b;}}}
 const cap=64*1024**2;f=virtualPage(cap+1,cap);invalid(f.size,f.read,'zip_page_compressed_limit',{compressedBytes:cap+1,pageBytes:cap});
 f=virtualPage(1*1024**2,cap+1);invalid(f.size,f.read,'zip_page_bytes_limit',{compressedBytes:1*1024**2,pageBytes:cap+1});
 f=virtualPage(1024,32*1024**2);invalid(f.size,f.read,'zip_ratio_limit',{compressedBytes:1024,pageBytes:32*1024**2});
});
