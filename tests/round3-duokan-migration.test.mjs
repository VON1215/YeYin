import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import {analyzeTxt,resolveTxtAnchor,TXT_MIGRATION_PARSER_VERSION} from '../scripts/duokan-txt-anchor.mjs';
import {convertAnnotations,makeEmptyV3,getActualV3Api,bookmarkDisplayQuote} from '../scripts/duokan-migrate-v3.mjs';

const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const byteAt=(s,needle)=>Buffer.byteLength(s.slice(0,s.indexOf(needle)));
const range=(a,b=a)=>[{byte_offset:a},{byte_offset:b}];
test('TXT exact original UTF-8 byte offset and unique whitespace-normalized sample use current paragraph mapping and reject mismatches',()=>{
  const prefix='\uFEFFChapter 1\r\n  opening first line\r\nChapter 2\r\n  \u6c34\u6d41 unique anchor.\r\n following line\r\n';
  const bytes=Buffer.from(prefix),analysis=analyzeTxt(bytes);
  const beg=byteAt(prefix,'\u6c34\u6d41'),sample='\u6c34\u6d41 unique anchor.\nfollowing line';
  assert.deepEqual(resolveTxtAnchor(analysis,range(beg),sample).anchor,{chapter:1,paragraph:1,character:0});
  assert.equal(resolveTxtAnchor(analysis,range(beg+1),sample).reason,'offset-not-character-boundary');
  assert.equal(resolveTxtAnchor(analysis,range(byteAt(prefix,'opening')),sample).reason,'sample-mismatch-at-offset');
  assert.equal(resolveTxtAnchor(analyzeTxt(Buffer.from('same line\nsame line')),range(0),'same line').reason,'sample-ambiguous');
  const end=beg+Buffer.byteLength('\u6c34\u6d41 unique anchor.');
  assert.deepEqual(resolveTxtAnchor(analysis,range(beg,end),'\u6c34\u6d41 unique anchor.','COMMENT').anchor,{chapter:1,paragraph:1,character:0});
  assert.equal(resolveTxtAnchor(analysis,range(beg,end-1),'\u6c34\u6d41 unique anchor.','COMMENT').reason,'note-range-mismatch');
});
test('GB18030 source byte boundary and UTF-16 paragraph anchor verified',()=>{
  const bytes=Buffer.concat([Buffer.from('Chapter 1\n'),Buffer.from([0xd6,0xd0]),Buffer.from(' exact GB anchor\n')]);
  const a=analyzeTxt(bytes);
  assert.equal(a.encoding,'gb18030');
  assert.deepEqual(resolveTxtAnchor(a,range(10),'\u4e2d exact GB anchor').anchor,{chapter:0,paragraph:1,character:0});
  assert.equal(resolveTxtAnchor(a,range(11),'\u4e2d exact GB anchor').reason,'offset-not-character-boundary');
});
test('repeated TXT text needs exact positive original byte span and exact current identity',()=>{
  const s='Chapter 1\nrepeat phrase\nother text\nrepeat phrase\n',bytes=Buffer.from(s),a=analyzeTxt(bytes);
  const begin=Buffer.byteLength(s.slice(0,s.lastIndexOf('repeat phrase'))),end=begin+Buffer.byteLength('repeat phrase');
  assert.equal(resolveTxtAnchor(a,range(begin,end),'repeat phrase','COMMENT').reason,'sample-ambiguous');
  assert.deepEqual(resolveTxtAnchor(a,range(begin,end),'repeat phrase','COMMENT',{allowExactRepeatedSpan:true}).anchor,{chapter:0,paragraph:3,character:0});
  assert.equal(resolveTxtAnchor(a,range(begin),'repeat phrase','BOOKMARK',{allowExactRepeatedSpan:true}).reason,'sample-ambiguous');
  assert.equal(resolveTxtAnchor(a,range(begin,end-1),'repeat phrase','COMMENT',{allowExactRepeatedSpan:true}).reason,'sample-ambiguous');
  const d=fs.mkdtempSync(path.join(os.tmpdir(),'migration-fixture-'));
  try{
    const f=path.join(d,'a.txt');fs.writeFileSync(f,bytes);const rows=[row(1,10,bytes,begin,'repeat phrase','COMMENT',end)];
    const current=makeEmptyV3();assert.equal(convertAnnotations(rows,{'10':f},current).summary.outputNotes,0);
    current.reading.books=[{id:sha(bytes),parserVersion:4,marks:[],notes:[]}];
    const result=convertAnnotations(rows,{'10':f},current);assert.equal(result.summary.outputNotes,1);assert.equal(result.archive.reading.books[0].parserVersion,4);
    assert.deepEqual(result.summary.counts['eligible-import'],{bookmarks:0,notes:1});
  }finally{fs.rmSync(d,{recursive:true,force:true});}
});
function row(id,book,bytes,offset,sample,type='BOOKMARK',end=offset){
 return {source_id:id,source_book_id:book,annotation_uuid:'synthetic-'+id,annotation_type:type,
 added_date:123,modified_date:234,annotation_range:JSON.stringify(range(offset,end)),annotation_sample:sample,
 annotation_body:type==='COMMENT'?JSON.stringify({note_text:'synthetic note',highlight_color:'yellow',public:false}):'',
 book_row_id:book,book_name:'Synthetic title',author:'Synthetic author',book_format:'TXT',file_size:bytes.length,book_uri:'file:///synthetic'};
}
test('V3 conversion preserves notes and bookmarks separately, deduplicates and retains all unverified records outside V3',()=>{
  const d=fs.mkdtempSync(path.join(os.tmpdir(),'migration-fixture-'));
  try{
    const s='Chapter 1\nOriginal first paragraph.\nUnique reading position.\nOriginal note phrase.\n',bytes=Buffer.from(s),f=path.join(d,'a.txt');
    fs.writeFileSync(f,bytes);
    const p=byteAt(s,'Unique'),n=byteAt(s,'Original note'),end=n+Buffer.byteLength('Original note phrase.');
    const current=makeEmptyV3();
    current.reading.books=[{id:sha(bytes),parserVersion:TXT_MIGRATION_PARSER_VERSION,marks:[],notes:[],metadata:{title:'Synthetic title',author:'Synthetic author',format:'txt',importOrder:1,visible:true,revision:{writer:'',counter:0,time:0}}}];
    const rows=[row(1,10,bytes,p,'Unique reading position.'),row(2,10,bytes,p,'Unique reading position.'),row(3,10,bytes,n,'Original note phrase.','COMMENT',end),
      {...row(4,11,bytes,p,'Unique reading position.'),book_row_id:null},row(5,12,bytes,p,'Unique reading position.'),row(6,10,bytes,p,'Invalid sample')];
    const result=convertAnnotations(rows,{'10':f},current);
    assert.equal(result.summary.total,6);
    assert.equal(result.summary.outputBookmarks,1);
    assert.equal(result.summary.outputNotes,1);
    assert.deepEqual(result.summary.counts['eligible-import'],{bookmarks:1,notes:1});
    assert.deepEqual(result.summary.counts['duplicate-source-anchor'],{bookmarks:1,notes:0});
    assert.deepEqual(result.summary.counts['unmatched-source-book'],{bookmarks:1,notes:0});
    assert.deepEqual(result.summary.counts['source-file-unavailable'],{bookmarks:1,notes:0});
    assert.deepEqual(result.summary.counts['sample-not-found'],{bookmarks:1,notes:0});
    assert.equal(result.archive.reading.books[0].notes[0].text,'synthetic note');
    assert.equal(result.archive.reading.books[0].marks[0].id,sha(bytes)+':0:2:0');
    const api=getActualV3Api();
    assert.equal(api.parseReadingDataCompositeV3(JSON.stringify(result.archive)).version,3);
    assert.equal(Object.keys(result.archive).sort().join(','),'format,reading,version');
    assert.equal(result.archive.reading.books[0].metadata,undefined);
    assert.equal(result.ledger[0].addedDate,123);
    assert.equal(result.ledger[0].modifiedDate,234);
    current.reading.books[0].parserVersion=4;
    const historical=convertAnnotations(rows,{'10':f},current);
    assert.deepEqual(historical.summary.counts['eligible-import'],{bookmarks:1,notes:1});
    assert.equal(historical.archive.reading.books[0].parserVersion,4);
    current.reading.books[0].parserVersion=3;
    const pending=convertAnnotations(rows,{'10':f},current);
    assert.deepEqual(pending.summary.counts['pending-current-parser-version'],{bookmarks:1,notes:1});
  }finally{fs.rmSync(d,{recursive:true,force:true});}
});
test('exact known source not imported stays pending; existing application tombstone not resurrected',()=>{
  const d=fs.mkdtempSync(path.join(os.tmpdir(),'migration-fixture-'));
  try{
    const s='Chapter 1\nUnique position.',bytes=Buffer.from(s),f=path.join(d,'a.txt');fs.writeFileSync(f,bytes);
    const rows=[row(1,10,bytes,byteAt(s,'Unique'),'Unique position.')], current=makeEmptyV3();
    let r=convertAnnotations(rows,{'10':f},current);
    assert.deepEqual(r.summary.counts['pending-missing-current-book'],{bookmarks:1,notes:0});
    const id=sha(bytes);
    current.reading.books=[{id,parserVersion:TXT_MIGRATION_PARSER_VERSION,marks:[{id:id+':0:1:0',chapter:0,paragraph:0,character:0,quote:'',text:'',deleted:true,revision:{writer:'9f7460f0-1897-4bd8-9a50-f7c4e8dac561',counter:1,time:100}}],notes:[]}];
    r=convertAnnotations(rows,{'10':f},current);
    assert.equal(r.summary.outputBookmarks,0);
    assert.deepEqual(r.summary.counts['existing-tombstone'],{bookmarks:1,notes:0});
  }finally{fs.rmSync(d,{recursive:true,force:true});}
});
test('bookmark preview begins with verified sentence text but preserves original anchor and note sample',()=>{
  const s='Chapter 1\n\u524d\u4e00\u53e5\u3002 \u201c\u65b0\u53e5\u4ece\u8fd9\u91cc\u5f00\u59cb\uff0c\u4fdd\u7559\u539f\u59cb\u4f4d\u7f6e\u3002\u201d\n',bytes=Buffer.from(s),a=analyzeTxt(bytes);
  const sample='\u4fdd\u7559\u539f\u59cb\u4f4d\u7f6e\u3002',off=byteAt(s,sample),found=resolveTxtAnchor(a,range(off),sample);
  assert.ok(found.anchor.character>0);
  assert.equal(bookmarkDisplayQuote(a,found.anchor,sample),'\u201c\u65b0\u53e5\u4ece\u8fd9\u91cc\u5f00\u59cb\uff0c\u4fdd\u7559\u539f\u59cb\u4f4d\u7f6e\u3002\u201d');
  const d=fs.mkdtempSync(path.join(os.tmpdir(),'migration-fixture-'));
  try{
    const f=path.join(d,'a.txt');fs.writeFileSync(f,bytes);const current=makeEmptyV3();current.reading.books=[{id:sha(bytes),parserVersion:TXT_MIGRATION_PARSER_VERSION,marks:[],notes:[]}];
    const rs=[row(1,10,bytes,off,sample,'BOOKMARK'),row(2,10,bytes,off,sample,'COMMENT',off+Buffer.byteLength(sample))];
    const result=convertAnnotations(rs,{'10':f},current);const book=result.archive.reading.books[0];
    assert.equal(book.marks[0].character,found.anchor.character);assert.equal(book.notes[0].character,found.anchor.character);
    assert.equal(book.notes[0].quote,sample);assert.equal(result.ledger[0].sample,sample);assert.equal(book.marks[0].quote,bookmarkDisplayQuote(a,found.anchor,sample));
  }finally{fs.rmSync(d,{recursive:true,force:true});}
});
