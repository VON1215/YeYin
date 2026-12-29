import assert from 'node:assert/strict';
import test from 'node:test';
import {crc32} from 'node:zlib';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import {analyzeEpubV4,resolveEpubV4Anchor,analyzeEpub} from '../scripts/duokan-epub-anchor.mjs';
import {convertAnnotations,makeEmptyV3} from '../scripts/duokan-migrate-v3.mjs';
function zip(entries){
 let offset=0;const locals=[],centers=[];
 for(const [name,v] of entries){const data=Buffer.from(v),key=Buffer.from(name),crc=crc32(data);const local=Buffer.alloc(30),central=Buffer.alloc(46);
 local.writeUInt32LE(0x04034b50);local.writeUInt16LE(20,4);local.writeUInt16LE(0x800,6);local.writeUInt32LE(crc,14);local.writeUInt32LE(data.length,18);local.writeUInt32LE(data.length,22);local.writeUInt16LE(key.length,26);
 central.writeUInt32LE(0x02014b50);central.writeUInt16LE(20,4);central.writeUInt16LE(20,6);central.writeUInt16LE(0x800,8);central.writeUInt32LE(crc,16);central.writeUInt32LE(data.length,20);central.writeUInt32LE(data.length,24);central.writeUInt16LE(key.length,28);central.writeUInt32LE(offset,42);
 locals.push(local,key,data);centers.push(central,key);offset+=30+key.length+data.length;
 }
 const c=Buffer.concat(centers),e=Buffer.alloc(22);e.writeUInt32LE(0x06054b50);e.writeUInt16LE(entries.length,8);e.writeUInt16LE(entries.length,10);e.writeUInt32LE(c.length,12);e.writeUInt32LE(offset,16);return Buffer.concat([...locals,c,e]);
}
function fixture(second='A second original chapter.'){
 const png=Buffer.alloc(24);Buffer.from([137,80,78,71,13,10,26,10]).copy(png);png.write('IHDR',12,'ascii');png.writeUInt32BE(30,16);png.writeUInt32BE(40,20);
 const manifest=[['cover','cover.html','application/xhtml+xml'],['c1','one.html','application/xhtml+xml'],['c2','two.html','application/xhtml+xml'],['img','image.png','image/png']].map(([id,href,type])=>`<item id="${id}" href="${href}" media-type="${type}"/>`).join('');
 return zip([['mimetype','application/epub+zip'],['META-INF/container.xml','<container><rootfiles><rootfile full-path="OPS/book.opf"/></rootfiles></container>'],['OPS/book.opf',`<package><metadata><title>Original fiction</title></metadata><manifest>${manifest}</manifest><spine><itemref idref="cover"/><itemref idref="c1"/><itemref idref="c2"/></spine></package>`],['OPS/cover.html','<body><img src="image.png"/></body>'],['OPS/one.html','<body><p>A unique original passage.</p></body>'],['OPS/two.html','<body><p>'+second+'</p></body>'],['OPS/image.png',png]]);
}
const range=(id,index)=>[{chapter_id:id,chapter_index:index,byte_offset:9999,para_index:999,atom_index:99,kernel_version:'x',book_revision:'x'}];
test('all immutable historical parser4 snapshots agree with text-only current spine, including exact reindex across an image-only chapter',()=>{
 const bytes=fixture(),now=analyzeEpub(bytes),old=analyzeEpubV4(bytes);
 assert.equal(old.parserVersion,4);assert.equal(now.chapters.length,3);assert.deepEqual(old.chapters.map(c=>[c.manifestId,c.rawSpineIndex]),[['c1',1],['c2',2]]);
 const sample='unique original passage',r=range('c1',1);
 assert.deepEqual(resolveEpubV4Anchor(old,r,sample).anchor,{chapter:0,paragraph:0,character:2});
 assert.equal(resolveEpubV4Anchor(old,r,sample).evidence,'historical-epub-v4-consensus+exact-current-spine-and-paragraph-proof');
});
test('legacy resolver fails closed on unverified index, duplicate sample, forged analysis or bad source',()=>{
 const old=analyzeEpubV4(fixture('A unique original passage.'));const sample='unique original passage';
 assert.ok(!resolveEpubV4Anchor(old,range('',1),sample).anchor);
 assert.ok(!resolveEpubV4Anchor(old,range('wrong-id',1),sample).anchor);
 assert.ok(!resolveEpubV4Anchor(old,range('c1',0),sample).anchor);
 assert.ok(!resolveEpubV4Anchor({...old},range('c1',1),sample).anchor);
 assert.ok(analyzeEpubV4(Buffer.from('invalid')).reason);
});
test('converter chooses historical EPUB parser only for same content ID and current v4 index',()=>{
 const bytes=fixture(),id=crypto.createHash('sha256').update(bytes).digest('hex'),dir=fs.mkdtempSync(path.join(os.tmpdir(),'duokan-epub-v4-'));
 try{
  const f=path.join(dir,'synthetic.epub');fs.writeFileSync(f,bytes);
  const row={source_id:1,source_book_id:10,annotation_uuid:'original-fixture',annotation_type:'BOOKMARK',added_date:1,modified_date:2,annotation_range:JSON.stringify(range('c1',1)),annotation_sample:'unique original passage',annotation_body:'',book_row_id:10,book_name:'Original fiction',author:'',book_format:'EPUB',file_size:bytes.length,book_uri:'file:///synthetic.epub'};
  const current=makeEmptyV3();current.reading.books=[{id,parserVersion:4,marks:[],notes:[]}];
  const old=convertAnnotations([row],{'10':f},current);assert.equal(old.archive.reading.books[0].parserVersion,4);assert.equal(old.archive.reading.books[0].marks[0].chapter,0);assert.deepEqual(old.summary.counts['eligible-import'],{bookmarks:1,notes:0});
  current.reading.books[0].id='b'.repeat(64);const absent=convertAnnotations([row],{'10':f},current);assert.equal(absent.archive.reading.books[0].parserVersion,5);assert.equal(absent.archive.reading.books[0].marks[0].chapter,1);assert.deepEqual(absent.summary.counts['pending-missing-current-book'],{bookmarks:1,notes:0});
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
