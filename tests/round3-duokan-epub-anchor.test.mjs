import assert from 'node:assert/strict';
import { test } from 'node:test';
import { crc32, deflateRawSync } from 'node:zlib';
import { analyzeEpub, resolveEpubAnchor } from '../scripts/duokan-epub-anchor.mjs';
import { extractEpubText } from '../entry/src/main/ets/service/EpubText.ts';
function zip(entries, deflate=false, flags=0x800){
 let offset=0;const locals=[],centers=[];
 for(const [name,v] of entries){const data=Buffer.from(v),key=Buffer.from(name),packed=deflate?deflateRawSync(data):data,method=deflate?8:0,crc=crc32(data);const local=Buffer.alloc(30),central=Buffer.alloc(46);
  local.writeUInt32LE(0x04034b50);local.writeUInt16LE(20,4);local.writeUInt16LE(flags,6);local.writeUInt16LE(method,8);local.writeUInt32LE(crc,14);local.writeUInt32LE(packed.length,18);local.writeUInt32LE(data.length,22);local.writeUInt16LE(key.length,26);
  central.writeUInt32LE(0x02014b50);central.writeUInt16LE(20,4);central.writeUInt16LE(20,6);central.writeUInt16LE(flags,8);central.writeUInt16LE(method,10);central.writeUInt32LE(crc,16);central.writeUInt32LE(packed.length,20);central.writeUInt32LE(data.length,24);central.writeUInt16LE(key.length,28);central.writeUInt32LE(offset,42);
  locals.push(local,key,packed);centers.push(central,key);offset+=local.length+key.length+packed.length;
 }
 const c=Buffer.concat(centers),e=Buffer.alloc(22);e.writeUInt32LE(0x06054b50);e.writeUInt16LE(entries.length,8);e.writeUInt16LE(entries.length,10);e.writeUInt32LE(c.length,12);e.writeUInt32LE(offset,16);return Buffer.concat([...locals,c,e]);
}
const content='<html><head><title>Hidden</title></head><body><p>Opening original sentence.</p><p id="g">A creek flowed near the <b>old bridge</b>.</p><p>A second original line.</p></body></html>';
function fixture(){
 const png=Buffer.alloc(24);Buffer.from([137,80,78,71,13,10,26,10]).copy(png);png.write('IHDR',12,'ascii');png.writeUInt32BE(30,16);png.writeUInt32BE(40,20);
 const manifest=[['nav','nav.html','application/xhtml+xml'],['empty','empty.html','application/xhtml+xml'],['cover','cover.html','application/xhtml+xml'],['c1','text/part.html','application/xhtml+xml'],['c2','text/repeat.html','application/xhtml+xml'],['png','image.png','image/png']].map(([id,href,type])=>`<item id="${id}" href="${href}" media-type="${type}"/>`).join('');
 return [['mimetype','application/epub+zip'],['META-INF/container.xml','<container><rootfiles><rootfile full-path="OPS/book.opf"/></rootfiles></container>'],['OPS/book.opf',`<package><metadata><title>Original fictitious specimen</title></metadata><manifest>${manifest}</manifest><spine><itemref idref="nav" linear="no"/><itemref idref="empty"/><itemref idref="png"/><itemref idref="cover"/><itemref idref="c1"/><itemref idref="c2"/></spine></package>`],['OPS/nav.html','<p>Navigation not indexed</p>'],['OPS/empty.html','<html><body></body></html>'],['OPS/cover.html','<body><img src="image.png"/></body>'],['OPS/text/part.html',content],['OPS/text/repeat.html','<p>Duplicate unique sample.</p><p>Duplicate unique sample.</p><p>One distinct </p><p>cross paragraph sample.</p>'],['OPS/image.png',png]];
}
const range=(id,index)=>[{chapter_id:id,chapter_index:index,byte_offset:999999,para_index:9999,atom_index:8888,kernel_version:'x',book_revision:'x'}];
test('same current app spine inclusion and loadChapter paragraph extraction, including image-only chapter',()=>{
 const a=analyzeEpub(zip(fixture(),true));assert.equal(a.parserVersion,5);assert.deepEqual(a.chapters.map(x=>[x.manifestId,x.rawSpineIndex]),[['cover',3],['c1',4],['c2',5]]);assert.deepEqual(a.chapters[1].paras,extractEpubText(content).paragraphs);
 const found=resolveEpubAnchor(a,range('c1',4),'creek flowed near the old bridge');assert.deepEqual(found.anchor,{chapter:1,paragraph:1,character:2});
 assert.deepEqual(resolveEpubAnchor(a,range('OPS/text/part.html',1),'creek flowed near the old bridge').anchor,found.anchor);
 assert.equal(resolveEpubAnchor(a,range('part.html',1),'creek flowed near the old bridge').reason,'unverified-chapter-identity');
});
test('only corroborated chapter, unique sample; source byte/para values do not become app anchors',()=>{
 const a=analyzeEpub(zip(fixture()));assert.equal(resolveEpubAnchor(a,range('c2',5),'Duplicate unique sample.').reason,'ambiguous-epub-sample');
 assert.equal(resolveEpubAnchor(a,range('c1',999),'creek flowed near the old bridge').reason,'unverified-chapter-identity');
 assert.equal(resolveEpubAnchor(a,range('c1',4),'Another sentence entirely.').reason,'epub-sample-not-found');
 assert.equal(resolveEpubAnchor(a,range('c1',4),'creek').reason,'missing-or-short-sample');
 assert.deepEqual(resolveEpubAnchor(a,range('c2',5),'One distinct\n cross paragraph sample.').anchor,{chapter:2,paragraph:2,character:0});
 assert.equal(resolveEpubAnchor(a,[], 'Original sentence').reason,'invalid-epub-range');
});
test('reject traversal, duplicate archive entries, corrupt local header and bad CRC',()=>{
 assert.throws(()=>analyzeEpub(zip([...fixture(),['../escape.txt','original fiction']])));
 assert.throws(()=>analyzeEpub(zip([...fixture(),['OPS/book.opf','spoof']])));
 const badLocal=zip(fixture());badLocal[0]=1;assert.throws(()=>analyzeEpub(badLocal));
 const badCrc=zip(fixture());const start=badCrc.indexOf(Buffer.from('Opening original sentence.'));assert.ok(start>0);badCrc[start]=89;assert.throws(()=>analyzeEpub(badCrc));
});
test('explicitly empty Duokan chapter ID needs a corroborated index candidate and unique sample in the whole book',()=>{
 const a=analyzeEpub(zip(fixture()));
 const sample='creek flowed near the old bridge';
 assert.deepEqual(resolveEpubAnchor(a,range('',4),sample).anchor,{chapter:1,paragraph:1,character:2});
 assert.equal(resolveEpubAnchor(a,range('',3),sample).reason,'unverified-epub-global-sample');
 assert.equal(resolveEpubAnchor(a,range('wrong-id',4),sample).reason,'unverified-chapter-identity');
 a.chapters[2].paras.push(sample);
 assert.equal(resolveEpubAnchor(a,range('',4),sample).reason,'ambiguous-epub-global-sample');
});

test('empty chapter ID can disambiguate raw and filtered chapter candidates only by a unique global sample',()=>{
 const a=analyzeEpub(zip(fixture()));
 // Raw spine index 4 identifies the first text chapter, but filtered index 4
 // can legitimately refer to another chapter after skipped entries.
 a.chapters.push({manifestId:'c3',path:'OPS/chapter3.html',rawSpineIndex:6,paras:['A separate original text.']});
 a.chapters.push({manifestId:'c4',path:'OPS/chapter4.html',rawSpineIndex:7,paras:['Filtered index match.']});
 const sample='creek flowed near the old bridge';
 const resolved=resolveEpubAnchor(a,range('',4),sample);
 assert.deepEqual(resolved.anchor,{chapter:1,paragraph:1,character:2});
 assert.equal(resolved.evidence,'empty-chapter-id+index-candidate+unique-whole-book-sample');
 assert.deepEqual(resolveEpubAnchor(a,range('',4),'Filtered index match.').anchor,{chapter:4,paragraph:0,character:0});
 assert.equal(resolveEpubAnchor(a,range('',4),'A separate original text.').reason,'unverified-epub-global-sample');
 assert.equal(resolveEpubAnchor(a,range('',4),'Original words absent.').reason,'unverified-epub-global-sample');
 assert.equal(resolveEpubAnchor(a,range('wrong-id',4),sample).reason,'unverified-chapter-identity');
 a.chapters[4].paras.push(sample);
 assert.equal(resolveEpubAnchor(a,range('',4),sample).reason,'ambiguous-epub-global-sample');
 a.chapters[4].paras.pop(); a.chapters[1].paras.push(sample);
 assert.equal(resolveEpubAnchor(a,range('',4),sample).reason,'ambiguous-epub-sample');
});

test('legacy non-encrypted ZIP 0x0816 flags accepted only when exact supported streams and checksums verify',()=>{
 for(const deflate of [false,true])assert.equal(analyzeEpub(zip(fixture(),deflate,0x0816)).chapters.length,3);
 for(const flags of [0x0817,0x0836,0x0856,0x1816,0x0810])assert.throws(()=>analyzeEpub(zip(fixture(),true,flags)));
 const corrupted=zip(fixture(),false,0x0816);const offset=corrupted.indexOf(Buffer.from('Navigation not indexed'));assert.ok(offset>0);corrupted[offset]=88;
 assert.throws(()=>analyzeEpub(corrupted)); // verify even unused compatibility entry
});
test('relative nested colon path only with full bounded in-memory verification; drives and URIs still rejected',()=>{
 const entries=fixture().map(([n,v])=>[n==='OPS/text/part.html'?'OPS/text/part:one.html':n,n==='OPS/book.opf'?v.replace('text/part.html','text/part:one.html'):v]);
 assert.equal(analyzeEpub(zip(entries,true)).chapters[1].path,'OPS/text/part:one.html');
 for(const name of ['C:/escape.txt','OPS/C:escape.txt','https:outside','../escape.txt','OPS/../escape.txt','OPS/evil\\name.txt'])assert.throws(()=>analyzeEpub(zip([...fixture(),[name,'Original text']])));
 const corrupted=zip([...fixture(),['OPS/text/unused:asset.txt','Unused original asset']],false);const offset=corrupted.indexOf(Buffer.from('Unused original asset'));assert.ok(offset>0);corrupted[offset]=88;
 assert.throws(()=>analyzeEpub(corrupted));
});

test('short COMMENT requires exact raw UTF8 byte span, endpoints, and uniquely restored app marker projection',()=>{
 const sample='creek';
 function endpoints(s,html=content,which=0){
  const raw=Buffer.from(html);let start=-1;for(let n=0;n<=which;n++)start=raw.indexOf(Buffer.from(s),start+1);
  assert.ok(start>=0);const first={chapter_id:'c1',chapter_index:4,para_index:2,atom_index:7,byte_offset:start,kernel_version:'x',book_revision:'x'};
  return [first,{...first,atom_index:7+[...s].length,byte_offset:start+Buffer.byteLength(s)}];
 }
 const a=analyzeEpub(zip(fixture()));const r=endpoints(sample);
 assert.deepEqual(resolveEpubAnchor(a,r,sample,'COMMENT').anchor,{chapter:1,paragraph:1,character:2});
 assert.equal(resolveEpubAnchor(a,r,sample,'COMMENT').evidence,'short-comment+chapter-index+exact-utf8-byte-span+parser-marker-proof');
 assert.ok(!resolveEpubAnchor(a,r,sample).anchor);assert.ok(!resolveEpubAnchor(a,r,sample,'BOOKMARK').anchor);
 assert.ok(!resolveEpubAnchor(a,[{...r[0],byte_offset:r[0].byte_offset+1},{...r[1],byte_offset:r[1].byte_offset+1}],sample,'COMMENT').anchor);
 for(const patch of [{chapter_id:''},{chapter_index:5},{para_index:3},{atom_index:100},{book_revision:'wrong'},{kernel_version:'wrong'}])assert.ok(!resolveEpubAnchor(a,[r[0],{...r[1],...patch}],sample,'COMMENT').anchor);
 const duplicate=content.replace('A second original line.','A second creek line.');
 const duplicateA=analyzeEpub(zip(fixture().map(([n,v])=>[n,n==='OPS/text/part.html'?duplicate:v])));
 assert.ok(!resolveEpubAnchor(duplicateA,endpoints(sample,duplicate),sample,'COMMENT').anchor);
 const hidden=content.replace('<title>Hidden</title>','<title>creek</title>');
 const hiddenA=analyzeEpub(zip(fixture().map(([n,v])=>[n,n==='OPS/text/part.html'?hidden:v])));
 assert.ok(!resolveEpubAnchor(hiddenA,endpoints(sample,hidden,0),sample,'COMMENT').anchor);
 assert.deepEqual(resolveEpubAnchor(hiddenA,endpoints(sample,hidden,1),sample,'COMMENT').anchor,{chapter:1,paragraph:1,character:2});
});

test('four-character multibyte COMMENT proves UTF8 offsets rather than UTF16 offsets',()=>{
 const sample='\u539f\u521b\u6587\u5b57';
 const html='<html><head><title>'+sample+'</title></head><body><p>prefix '+sample+' suffix</p></body></html>';
 const a=analyzeEpub(zip(fixture().map(([n,v])=>[n,n==='OPS/text/part.html'?html:v])));
 const raw=Buffer.from(html),start=raw.lastIndexOf(Buffer.from(sample));
 const first={chapter_id:'c1',chapter_index:4,para_index:1,atom_index:7,byte_offset:start,kernel_version:'x',book_revision:'x'};
 const end={...first,atom_index:11,byte_offset:start+12};
 assert.deepEqual(resolveEpubAnchor(a,[first,end],sample,'COMMENT').anchor,{chapter:1,paragraph:0,character:7});
 assert.ok(!resolveEpubAnchor(a,[first,{...end,byte_offset:start+4}],sample,'COMMENT').anchor);
 assert.ok(!resolveEpubAnchor(a,[{...first,byte_offset:start+1},end],sample,'COMMENT').anchor);
});
