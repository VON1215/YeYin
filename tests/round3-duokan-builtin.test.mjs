import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {stripTypeScriptTypes} from 'node:module';
import {paragraphSlices,txtBomLength} from '../entry/src/main/ets/service/TxtStructure.ts';
import {extractEpubText} from '../entry/src/main/ets/service/EpubText.ts';
const source=fs.readFileSync(new URL('../entry/src/main/ets/model/DuokanMigration.ts',import.meta.url),'utf8').replace(/^import[^;]+;/gm,'').replace(/^export /gm,'');
const api=vm.runInNewContext(stripTypeScriptTypes(source)+'\n({duokanResolveTxt,duokanUniqueTxtBookmarkPosition,duokanOrderedTxtBookmarkPosition,DuokanTxtOrderWitness,duokanTxtTextAnchor,duokanResolveEpub,duokanEpubGlobalMatches,duokanEpubIndexModes,duokanShortEpubComment,duokanReadingPosition,duokanReadingTime,duokanPathWitness,duokanTxtProgressConsistent,duokanTxtReadingPosition,duokanEpubReadingPosition,duokanRange,duokanNormalized,duokanQuote,duokanSourceName})',{paragraphSlices,Uint8Array});
const decode=b=>new TextDecoder('utf-8',{fatal:true}).decode(b);
test('TXT exact byte offset, unicode and note span map to current paragraph; malformed, repeated, or wrong text fail closed',()=>{
 const s='Chapter 1\nFirst. A new sentence, unique 水流 passage.\nRepeat phrase.\nRepeat phrase.',bytes=Buffer.from(s);
 const c={start:0,end:bytes.length,text:s,paras:paragraphSlices(s).map(x=>x.text)};
 const sample='unique 水流 passage.',offset=Buffer.byteLength(s.slice(0,s.indexOf(sample))),end=offset+Buffer.byteLength(sample);
 const match=(range,sample,type='BOOKMARK')=>api.duokanResolveTxt(bytes,s,c,0,range,sample,type,decode,0,api.duokanNormalized(s));
 const range=(start,end=start)=>[{byte_offset:start},{byte_offset:end}];
 const found=match(range(offset),sample);
 assert.equal(found.anchor.character, 'First. A new sentence, '.length);
 assert.equal(api.duokanQuote(c.paras[found.anchor.paragraph],found.anchor.character,sample),'A new sentence, unique 水流 passage.');
 assert.ok(match(range(offset,end),sample,'COMMENT').anchor);
 assert.equal(match(range(offset+8),sample).anchor,undefined);
 assert.equal(match(range(offset,end-1),sample,'COMMENT').anchor,undefined);
 const repeat=Buffer.byteLength(s.slice(0,s.lastIndexOf('Repeat phrase.')));
 assert.equal(match(range(repeat),'Repeat phrase.').reason,'sample-ambiguous');
 assert.ok(match(range(repeat,repeat+Buffer.byteLength('Repeat phrase.')),'Repeat phrase.','COMMENT').anchor);
});
test('EPUB corroborates manifest/path and spine index, rejects conflicting IDs and ambiguous whole-book or short samples',()=>{
 const chapters=[{manifestId:'a',path:'Text/a.xhtml',rawSpineIndex:1,paras:['A unique opening passage.','Extended text.']},{manifestId:'b',path:'Text/b.xhtml',rawSpineIndex:2,paras:['Another unique sample.']}];
 const find=(id,index,sample)=>api.duokanResolveEpub(chapters,[{chapter_id:id,chapter_index:index}],sample);
 assert.ok(find('a',1,'A unique opening passage.').anchor);
 assert.ok(find('Text/a.xhtml',0,'A unique opening passage.').anchor);
 assert.equal(find('b',0,'A unique opening passage.').anchor,undefined);
 assert.ok(find('',1,'A unique opening passage.').anchor);
 assert.equal(find('a',1,'short').reason,'missing-or-short-sample');
 chapters[1].paras.push('A unique opening passage.');
 assert.equal(find('',1,'A unique opening passage.').reason,'ambiguous-epub-global-sample');
});
test('invalid JSON range never becomes an anchor; source URI reduced to filename',()=>{
 assert.equal(api.duokanRange('{}').length,0);assert.equal(api.duokanRange('[null]').length,0);
 assert.equal(api.duokanSourceName('file:///fiction/Foo%20Bar.txt'),'foo bar.txt');
});

test('short EPUB note requires raw UTF-8 span, source identity, production paragraph round-trip and unique sample',()=>{
 const raw='<p>Original 水流河岸 nearby.</p>',sample='水流河岸';
 const data=Buffer.from(raw),begin=Buffer.byteLength(raw.slice(0,raw.indexOf(sample))),end=begin+Buffer.byteLength(sample);
 const extract=s=>extractEpubText(s).paragraphs;
 const chapters=[{manifestId:'a',path:'Text/a.xhtml',rawSpineIndex:0,paras:extract(raw)}];
 const point=(offset,atom)=>({byte_offset:offset,atom_index:atom,chapter_id:'a',chapter_index:0,para_index:0,kernel_version:'x',book_revision:'x'});
 const call=(a,b)=>api.duokanShortEpubComment(chapters,[a,b],sample,()=>data,decode,s=>Buffer.from(s),extract);
 const result=call(point(begin,0),point(end,4));assert.ok(result.anchor);assert.equal(result.anchor.character,'Original '.length);
 assert.equal(call(point(begin+1,0),point(end,4)).anchor,undefined);
 assert.equal(call(point(begin,0),point(end,3)).anchor,undefined);
});

import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {getActualV3Api} from '../scripts/duokan-migrate-v3.mjs';
import {UnresolvedAnnotationArchive, UnresolvedAnnotationRecord, UnresolvedAnnotationBook, parseUnresolvedAnnotationRecord,parseUnresolvedAnnotationArchive} from '../entry/src/main/ets/model/UnresolvedAnnotations.ts';
const md=s=>crypto.createHash('sha256').update(s).digest('hex');
const readSource=n=>fs.readFileSync(new URL(n,import.meta.url),'utf8').replace(/^import\s+[\s\S]*?;\s*/gm,'').replace(/^export\s+/gm,'');
test('service converts actual SQLite copy in read-only mode, checks source identity, emits strict V4, and cleans temporary files',async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'yueting-duokan-builtin-'));const temp=path.join(dir,'cache');fs.mkdirSync(temp);
 const srcDb=path.join(dir,'Bookshelf.db'),srcBook=path.join(dir,'Fiction.txt');
 const sample='Unique bookmark position.',note='Unique note selection.';
 const text='Chapter 1\n'+sample+'\n'+note+'\n',bytes=Buffer.from(text);fs.writeFileSync(srcBook,bytes);
 const db=new DatabaseSync(srcDb);
 db.exec('CREATE TABLE books (_id INTEGER,book_name TEXT,author TEXT,book_format TEXT,file_size INTEGER,book_uri TEXT,last_reading_date INTEGER,last_reading_position TEXT,reading_statistics TEXT); CREATE TABLE annotations (_id INTEGER,book_id INTEGER,annotation_uuid TEXT,annotation_type TEXT,added_date INTEGER,modified_date INTEGER,annotation_range TEXT,annotation_sample TEXT,annotation_body TEXT);');
 const b=db.prepare('INSERT INTO books VALUES(?,?,?,?,?,?,?,?,?)');const date=1700000000000;const position=JSON.stringify({byte_offset:Buffer.byteLength('Chapter 1\n'),percent:25});b.run(1,'Fiction','Synthetic Author','TXT',bytes.length,'/original/private/Fiction.txt',date,position,JSON.stringify({readMillis:43210,readChars:999,traceId:'excluded'}));b.run(2,'Missing','Unknown','TXT',3,'/original/private/Missing.txt',date,position,JSON.stringify({readMillis:0}));b.run(3,'No mark','Unknown','TXT',bytes.length,'/original/private/Fiction.txt',date,position,JSON.stringify({readMillis:0}));
 const a=db.prepare('INSERT INTO annotations VALUES(?,?,?,?,?,?,?,?,?)');
 const at=s=>Buffer.byteLength(text.slice(0,text.indexOf(s))),range=(l,r=l)=>JSON.stringify([{byte_offset:l},{byte_offset:r}]);
 a.run(1,1,'mark1','BOOKMARK',1,2,range(at(sample)),sample,'');
 a.run(2,1,'note2','COMMENT',1,2,range(at(note),at(note)+Buffer.byteLength(note)),note,JSON.stringify({note_text:'Original note'}));
 a.run(3,2,'missing3','BOOKMARK',1,2,range(0),'Missing original sample.','');
 db.close();
 const original=md(fs.readFileSync(srcDb));
 try{
  const realFs={
    OpenMode:{READ_ONLY:0,WRITE_ONLY:1,CREATE:2,TRUNC:4},
    open(f,mode){return this.openSync(f,mode);},openSync(f,mode){return {fd:fs.openSync(f,mode===0?'r':'w'),path:f};},
    close(f){fs.closeSync(f.fd);},closeSync(f){fs.closeSync(f.fd);},
    stat(fd){return this.statSync(fd);},statSync(fd){const s=typeof fd==='number'?fs.fstatSync(fd):fs.statSync(fd);return {size:s.size,mtime:s.mtimeMs};},
    read(fd,b){return this.readSync(fd,b);},readSync(fd,b){return fs.readSync(fd,Buffer.from(b),0,b.byteLength,null);},
    write(fd,b){return fs.writeSync(fd,Buffer.from(b));},fsync(fd){fs.fsyncSync(fd);},
    accessSync(p){return fs.existsSync(p);},rmdirSync(p){fs.rmSync(p,{recursive:true,force:true});},mkdirSync(p){fs.mkdirSync(p,{recursive:true});}
  };
  const relationalStore={SecurityLevel:{S1:1},async getRdbStore(_ctx,cfg){
    assert.ok(cfg.rootDir.startsWith(temp));assert.equal(cfg.allowRebuild,false);
    const sql=new DatabaseSync(path.join(cfg.rootDir,cfg.name),{readOnly:true});
    return {async querySql(query){const statement=sql.prepare(query);statement.setReturnArrays(true);const rows=statement.all();let i=-1;
      return {goToNextRow(){return ++i<rows.length;},goToFirstRow(){i=0;return rows.length>0;},getString(j){return String(rows[i][j]);},getLong(j){return Number(rows[i][j]);},isColumnNull(j){return rows[i][j]===null;},close(){}};
    },async close(){sql.close();}};
  }};
  const util={generateRandomUUID:()=>crypto.randomUUID(),TextDecoder:{create:(e,o)=>({decodeToString:b=>new TextDecoder(e,o).decode(b)})},TextEncoder:class{encodeInto(s){return new TextEncoder().encode(s);}}};
  const cryptoFramework={createMd(){const h=crypto.createHash('sha256');return {update:b=>h.update(b.data),digest:()=>({data:h.digest()})};}};
  const pvm=vm.runInNewContext(stripTypeScriptTypes(readSource('../entry/src/main/ets/model/DuokanMigration.ts'))+'\n({DuokanSourceRow,DuokanReadingRow,DuokanProgressSummary,DuokanChapter,DuokanMatch,DuokanAnchor,duokanReadingTime,duokanPathWitness,duokanTxtProgressConsistent,duokanReadingPosition,duokanTxtReadingPosition,duokanEpubReadingPosition,duokanCompareName,duokanNormalized,duokanSourceName,duokanRange,duokanResolveTxt,duokanUniqueTxtBookmarkPosition,duokanOrderedTxtBookmarkPosition,DuokanTxtOrderWitness,duokanTxtTextAnchor,duokanResolveEpub,duokanEpubGlobalMatches,duokanEpubIndexModes,duokanShortEpubComment,duokanQuote,duokanTrim})',{paragraphSlices,Uint8Array});
  const actual=getActualV3Api();
  class ReadingDataAnnotation{constructor(){Object.assign(this,{id:'',chapter:0,paragraph:0,character:0,quote:'',text:'',revision:{writer:'',counter:0,time:0},deleted:false});}}
  class ReadingDataBook{constructor(){Object.assign(this,{id:'',parserVersion:0,marks:[],notes:[]});}}
  class ReadingDataProgress{constructor(){Object.assign(this,{chapter:0,paragraph:0,character:0,lastRead:0,readMs:0,progressBp:0});}}
  class Book{}
  const encodeLocalReadingDataV4=(v3,u)=>JSON.stringify({format:'yueting-local-reading-data',version:4,portable:actual.parseReadingDataCompositeV3(JSON.stringify(v3)),unresolved:parseUnresolvedAnnotationArchive(JSON.stringify(u))});
  const realBook={id:md(bytes),title:'Fiction',uri:srcBook,encoding:'utf-8',format:'txt',parserVersion:6,lastRead:0,chapters:[{start:0,end:bytes.length}]};
  let identityCalls=0,mutateAfterChoice=false;
  const context={...pvm,txtBomLength,fs:realFs,relationalStore,util,cryptoFramework,Book,BookSourceAccess:{validationSource:async (b,root)=>{if(mutateAfterChoice){const changed=Buffer.from(bytes);changed[0]^=1;fs.writeFileSync(srcBook,changed);mutateAfterChoice=false;}return root==='existing-folder-grant'?{...b,uri:srcBook}:b;}},ReadingDataArchive:actual.ReadingDataArchive,ReadingDataBook,ReadingDataAnnotation,ReadingDataProgress,mergeReadingDataProgress:(a,b)=>a.lastRead>b.lastRead?a:b,ReadingDataCompositeV3:actual.ReadingDataCompositeV3,UnresolvedAnnotationArchive,UnresolvedAnnotationRecord,UnresolvedAnnotationBook,parseUnresolvedAnnotationRecord,encodeLocalReadingDataV4,bookIdentity:async u=>{identityCalls++;return md(fs.readFileSync(u))},loadChapter:()=>paragraphSlices(text).map(p=>p.text),extractEpubText,duokanEpubSpine:()=>[],setTimeout};
  const resolveBook=vm.runInNewContext(stripTypeScriptTypes(readSource('../entry/src/main/ets/service/DuokanBookAnalysis.ets'))+'\nanalyzeDuokanBook',context);
  // Same worker entry contract as production, using an in-process deterministic
  // adapter to exercise the actual CPU implementation and host merger.
  context.DuokanTasks={encode:async(archive,pending,active)=>{assert.ok(active());return encodeLocalReadingDataV4(archive,pending);},resolve:async(root,book,size,rows,reading,withAnnotations,active)=>JSON.parse(JSON.stringify(await resolveBook(root,JSON.parse(JSON.stringify(book)),size,JSON.parse(JSON.stringify(rows)),reading&&JSON.parse(JSON.stringify(reading)),withAnnotations,active)))};
  const convert=vm.runInNewContext(stripTypeScriptTypes(readSource('../entry/src/main/ets/service/DuokanImport.ets'))+'\nconvertDuokanDatabase',context);
  let summary;const data=JSON.parse(await convert({cacheDir:temp,filesDir:dir},srcDb,[realBook],()=>true,s=>summary=s));
  assert.equal(data.portable.reading.books[0].marks.length,1);assert.equal(data.portable.reading.books[0].notes[0].text,'Original note');
  assert.equal(data.portable.reading.books[0].progress.lastRead,date);assert.equal(data.portable.reading.books[0].progress.readMs,43210);assert.equal(data.portable.reading.books[0].progress.progressBp,2500);assert.equal(data.portable.reading.books[0].progress.paragraph,1);assert.equal(summary.positionRecords,3);assert.equal(summary.importedPositions,1);assert.equal(summary.skippedPositions,2);assert.equal(summary.importedDurations,1);assert.equal(JSON.stringify(data).includes('excluded'),false);
  assert.equal(data.unresolved.records.length,1);assert.equal(data.unresolved.records[0].originalSample,'Missing original sample.');
  assert.equal(JSON.stringify(data).includes('/original/private/'),false);
  assert.equal(md(fs.readFileSync(srcDb)),original);assert.equal(md(fs.readFileSync(srcBook)),realBook.id);assert.equal(fs.readdirSync(temp).length,0);
  const newer=JSON.parse(await convert({cacheDir:temp,filesDir:dir},srcDb,[Object.assign({},realBook,{lastRead:date+1})],()=>true,s=>summary=s));assert.equal(newer.portable.reading.books[0].progress,undefined);assert.equal(summary.preservedNewerPositions,1);
  const currentRecord={...data.portable.reading.books[0],progress:{...data.portable.reading.books[0].progress,lastRead:date+1,progressBp:5000,paragraph:2,readMs:10}};const olderDuration=JSON.parse(await convert({cacheDir:temp,filesDir:dir},srcDb,[{...realBook,lastRead:date+1}],()=>true,s=>summary=s,{reading:{books:[currentRecord]},unresolved:{records:[]},progressOnly:true}));assert.equal(olderDuration.portable.reading.books[0].progress.lastRead,date+1);assert.equal(olderDuration.portable.reading.books[0].progress.paragraph,2);assert.equal(olderDuration.portable.reading.books[0].progress.readMs,43210);assert.equal(summary.importedPositions,0);assert.equal(summary.importedDurations,1);
  const repeat=JSON.parse(await convert({cacheDir:temp,filesDir:dir},srcDb,[realBook],()=>true,s=>summary=s,{reading:data.portable.reading,unresolved:data.unresolved,progressOnly:false}));assert.equal(repeat.portable.reading.books.length,0);assert.equal(repeat.unresolved.records.length,0);assert.equal(summary.preservedExistingAnnotations,3);
  const movedSource={...realBook,uri:'/Fiction.txt',sourceRoot:'existing-folder-grant'};const progressOnly=JSON.parse(await convert({cacheDir:temp,filesDir:dir},srcDb,[movedSource],()=>true,s=>summary=s,{reading:{books:[]},unresolved:{records:[]},progressOnly:true}));assert.equal(progressOnly.portable.reading.books[0].marks.length,0);assert.equal(progressOnly.portable.reading.books[0].notes.length,0);assert.equal(progressOnly.unresolved.records.length,0);assert.equal(summary.importedPositions,1);
  const changed=JSON.parse(await convert({cacheDir:temp,filesDir:dir},srcDb,[Object.assign({},realBook,{id:'a'.repeat(64)})],()=>true));
  assert.equal(changed.portable.reading.books.length,0);assert.equal(changed.unresolved.records.length,3);
  assert.equal(identityCalls,0,'TXT uses SHA of actual read bytes, no repeated bookIdentity before reading');
  mutateAfterChoice=true;try{const changedBytes=JSON.parse(await convert({cacheDir:temp,filesDir:dir},srcDb,[realBook],()=>true));assert.equal(changedBytes.portable.reading.books.length,0);assert.equal(changedBytes.unresolved.records.length,3);}finally{fs.writeFileSync(srcBook,bytes);}
  const update=new DatabaseSync(srcDb);update.prepare('UPDATE books SET reading_statistics=? WHERE _id=1').run(JSON.stringify({readMillis:0}));update.close();
  const zeroDuration=JSON.parse(await convert({cacheDir:temp,filesDir:dir},srcDb,[realBook],()=>true,s=>summary=s,{reading:{books:[]},unresolved:{records:[]},progressOnly:true}));assert.equal(zeroDuration.portable.reading.books[0].progress.readMs,0);assert.equal(summary.importedDurations,0);
  const merged=actual.mergeReadingDataCompositeV3(data.portable,zeroDuration.portable);assert.equal(merged.reading.books[0].progress.readMs,43210);
  const durationDb=new DatabaseSync(srcDb);
  durationDb.prepare('UPDATE books SET last_reading_position=?,reading_statistics=? WHERE _id=1')
    .run(JSON.stringify({percent:25}),JSON.stringify({readMillis:43210}));
  durationDb.close();
  const durationOnly=JSON.parse(await convert({cacheDir:temp,filesDir:dir},srcDb,[realBook],()=>true,s=>summary=s));
  assert.equal(durationOnly.portable.reading.books[0].progress.readMs,43210);
  assert.equal(durationOnly.portable.reading.books[0].progress.lastRead,0);
  assert.equal(summary.importedPositions,0);
  assert.equal(summary.importedDurations,1);
  // Independently witnessed reading row with zero annotations. A logical grant
  // path preserves the original immediate parent+basename without exporting it.
  const solo=new DatabaseSync(srcDb);
  solo.exec('DELETE FROM annotations; DELETE FROM books WHERE _id<>1');
  const pos=JSON.stringify({byte_offset:at(sample),percent:at(sample)*100/bytes.length});
  solo.prepare('UPDATE books SET book_uri=?,last_reading_position=? WHERE _id=1').run('file:///old/private/Fiction.txt',pos);
  solo.close();
  const exact={...realBook,title:'Different display title (EPUB metadata or inferred title)',uri:'/private/Fiction.txt',sourceRoot:'existing-folder-grant'};
  const run=async(books)=>JSON.parse(await convert({cacheDir:temp,filesDir:dir},srcDb,books,()=>true,s=>summary=s));
  const noMarks=await run([exact]);assert.equal(noMarks.portable.reading.books[0].progress.paragraph,1);assert.equal(summary.importedPositions,1);assert.equal(summary.skippedPositions,0);assert.equal(noMarks.unresolved.records.length,0);assert.equal(JSON.stringify(noMarks).includes('/old/'),false);
  assert.equal((await run([{...exact,uri:'/other/Fiction.txt'}])).portable.reading.books.length,0);
  assert.equal((await run([{...exact,uri:'/private/Other.txt'}])).portable.reading.books.length,0);
  assert.equal((await run([exact,{...exact,id:'b'.repeat(64)}])).portable.reading.books.length,0);
  assert.equal((await run([{...exact,id:'a'.repeat(64)}])).portable.reading.books.length,0);
  assert.equal((await run([{...exact,lastRead:date+1}])).portable.reading.books.length,0);assert.equal(summary.preservedNewerPositions,1);
  const invalid=new DatabaseSync(srcDb);
  invalid.prepare('UPDATE books SET last_reading_position=? WHERE _id=1').run(JSON.stringify({byte_offset:at(sample),percent:99}));
  invalid.close();assert.equal((await run([exact])).portable.reading.books.length,0);assert.equal(summary.skippedPositions,1);
  // Zero sentinel may skip only a proven whitespace/BOM prefix.
  const zeroDb=new DatabaseSync(srcDb);
  const prefix=Buffer.from('\n'),startBytes=Buffer.concat([prefix,bytes]);
  fs.writeFileSync(srcBook,startBytes);
  zeroDb.prepare('UPDATE books SET file_size=?,last_reading_position=? WHERE _id=1').run(startBytes.length,JSON.stringify({byte_offset:0,percent:0.1}));
  zeroDb.close();
  const initial={...exact,id:md(startBytes),chapters:[{start:1,end:startBytes.length}]};
  const startData=await run([initial]);assert.equal(startData.portable.reading.books[0].progress.paragraph,0);assert.equal(startData.portable.reading.books[0].progress.character,0);assert.equal(startData.portable.reading.books[0].progress.lastRead,date);
  const repeatStart=JSON.parse(await convert({cacheDir:temp,filesDir:dir},srcDb,[initial],()=>true,s=>summary=s,{reading:startData.portable.reading,unresolved:startData.unresolved,progressOnly:false}));assert.equal(repeatStart.portable.reading.books.length,0);assert.equal(summary.preservedNewerPositions,1);
  const notWhitespace=Buffer.from(startBytes);notWhitespace[0]=65;fs.writeFileSync(srcBook,notWhitespace);
  assert.equal((await run([{...initial,id:md(notWhitespace)}])).portable.reading.books.length,0);
  fs.writeFileSync(srcBook,bytes);
  await assert.rejects(convert({cacheDir:temp,filesDir:dir},srcDb,[],()=>false));assert.equal(fs.readdirSync(temp).length,0);
  // Changed-size original: exact title + filename and two independent unique
  // long quotations allow annotations only; never carry old reading offsets.
  const revPath=path.join(dir,'Revision.txt'),revDbPath=path.join(dir,'Revision.db'),revDb=new DatabaseSync(revDbPath);
  revDb.exec('CREATE TABLE books (_id INTEGER,book_name TEXT,author TEXT,book_format TEXT,file_size INTEGER,book_uri TEXT,last_reading_date INTEGER,last_reading_position TEXT,reading_statistics TEXT); CREATE TABLE annotations (_id INTEGER,book_id INTEGER,annotation_uuid TEXT,annotation_type TEXT,added_date INTEGER,modified_date INTEGER,annotation_range TEXT,annotation_sample TEXT,annotation_body TEXT);');
  const first='Original unique first long paragraph for proven revision source matching.';
  const second='Another distinct complete long paragraph provides independent evidence.';
  const older='Chapter 1\n'+first+'\n'+second+'\n',newerSource='Chapter 1\nNew inserted paragraph.\n'+first+'\n'+second+'\n';
  const revBytes=Buffer.from(newerSource);fs.writeFileSync(revPath,revBytes);
  revDb.prepare('INSERT INTO books VALUES(?,?,?,?,?,?,?,?,?)').run(1,'Revision','Fixture','TXT',Buffer.byteLength(older),'/original/Revision.txt',date,JSON.stringify({byte_offset:5,percent:10}),JSON.stringify({readMillis:1000}));
  const revInsert=revDb.prepare('INSERT INTO annotations VALUES(?,?,?,?,?,?,?,?,?)');
  for(const [i,sample] of [first,second].entries())revInsert.run(i+1,1,'rev'+i,'BOOKMARK',1,2,range(Buffer.byteLength(older.slice(0,older.indexOf(sample)))),sample,'');
  revDb.close();
  context.loadChapter=()=>paragraphSlices(newerSource).map(p=>p.text);
  const revisionBook={...realBook,title:'Revision',uri:revPath,id:md(revBytes),chapters:[{start:0,end:revBytes.length}]};
  const revision=JSON.parse(await convert({cacheDir:temp,filesDir:dir},revDbPath,[revisionBook],()=>true));
  assert.equal(revision.portable.reading.books[0].marks.length,2);
  assert.equal(revision.portable.reading.books[0].progress,undefined);
  const incorrect=new DatabaseSync(revDbPath);incorrect.prepare('DELETE FROM annotations WHERE _id=2').run();incorrect.close();
  const insufficient=JSON.parse(await convert({cacheDir:temp,filesDir:dir},revDbPath,[revisionBook],()=>true));
  assert.equal(insufficient.portable.reading.books.length,0);assert.equal(insufficient.unresolved.records[0].reason,'source-size-mismatch');
  context.loadChapter=()=>paragraphSlices(text).map(p=>p.text);
  const large=new DatabaseSync(srcDb);
  const insert=large.prepare('INSERT INTO books VALUES(?,?,?,?,?,?,?,?,?)');
  const paddedPosition=JSON.stringify({byte_offset:0,percent:0})+' '.repeat(65000);
  large.exec('BEGIN');
  for(let id=10;id<145;id++)insert.run(id,'Original fixture '+id,'Fixture','TXT',bytes.length,'',date,paddedPosition,null);
  large.exec('COMMIT');large.close();
  await assert.rejects(convert({cacheDir:temp,filesDir:dir},srcDb,[],()=>true),/exceeds conversion capacity/);
  assert.equal(fs.readdirSync(temp).length,0);
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});


test('reading positions require exact byte coordinates, not percent only, and real millisecond dates',()=>{
 const text='Chapter 1\nUnique 水流 passage.',bytes=Buffer.from(text);
 const chapter={start:0,end:bytes.length,text,paras:paragraphSlices(text).map(x=>x.text)};
 const off=Buffer.byteLength(text.slice(0,text.indexOf('水流')));
 const result=api.duokanTxtReadingPosition(bytes,chapter,0,off,0,decode);assert.ok(result.anchor);
 assert.equal(api.duokanTxtReadingPosition(bytes,chapter,0,off+1,0,decode).anchor,undefined);
 assert.equal(api.duokanReadingPosition('{"percent":33}'),undefined);
 assert.equal(api.duokanReadingTime(1700000000,1700000100000),0);
 assert.equal(api.duokanReadingTime(1700000000000,1700000100000),1700000000000);
 const html='<p>Original 水流河岸 nearby.</p>',raw=Buffer.from(html);
 const start=Buffer.byteLength(html.slice(0,html.indexOf('水流'))),extract=s=>extractEpubText(s).paragraphs;
 const chapters=[{manifestId:'a',path:'Text/a.xhtml',rawSpineIndex:0,paras:extract(html)}];
 const point={chapter_id:'a',chapter_index:0,byte_offset:start,percent:10};
 const found=api.duokanEpubReadingPosition(chapters,point,()=>raw,decode,s=>Buffer.from(s),extract);
 assert.equal(found.anchor.character,'Original '.length);
 assert.equal(api.duokanEpubReadingPosition(chapters,{...point,byte_offset:start+1},()=>raw,decode,s=>Buffer.from(s),extract).anchor,undefined);
 assert.equal(api.duokanEpubReadingPosition(chapters,{...point,chapter_id:'wrong'},()=>raw,decode,s=>Buffer.from(s),extract).anchor,undefined);
});




test('EPUB whitespace-only marker projections preserve exactly one legal boundary',()=>{
 const extract=s=>extractEpubText(s).paragraphs;
 const run=(html,offset,parser=extract)=>{
  const raw=Buffer.from(html),point={chapter_id:'a',chapter_index:0,byte_offset:Buffer.byteLength(html.slice(0,offset)),percent:20};
  return api.duokanEpubReadingPosition([{manifestId:'a',path:'Text/a.xhtml',rawSpineIndex:0,paras:extract(html)}],point,()=>raw,decode,s=>Buffer.from(s),parser);
 };
 const html='<p>First paragraph.</p>\n<p>Second paragraph.</p>';
 const next=run(html,html.indexOf('\n'));assert.equal(next.anchor.paragraph,1);assert.equal(next.anchor.character,0);
 const terminal='<body><p>First paragraph.</p>\n</body>';
 const end=run(terminal,terminal.indexOf('</body>'));assert.equal(end.anchor.paragraph,0);assert.equal(end.anchor.character,'First paragraph.'.length);
 const whitespace='<p>  First paragraph.</p>';
 const first=run(whitespace,whitespace.indexOf('First')-1);assert.equal(first.anchor.paragraph,0);assert.equal(first.anchor.character,0);
 const ambiguous='<p>First   paragraph.</p>';
 // An artificial extractor that preserves the original whitespace yet inserts
 // the marker changing only whitespace must not select among equivalent offsets.
 const marker='YUETING_MIGRATION_READING_POSITION_abc987xyz';
 const altered=s=>s.includes(marker)?['First '+marker+' paragraph.']:['First   paragraph.'];
 const raw=Buffer.from(ambiguous);
 const point={chapter_id:'a',chapter_index:0,byte_offset:ambiguous.indexOf('   ')+1,percent:20};
 const chapter={manifestId:'a',path:'Text/a.xhtml',rawSpineIndex:0,paras:['First   paragraph.']};
 assert.equal(api.duokanEpubReadingPosition([chapter],point,()=>raw,decode,s=>Buffer.from(s),altered).anchor,undefined);
 const malicious=s=>s.includes(marker)?['Changed paragraph.',marker,'Second paragraph.']:extract(s);
 assert.equal(run(html,html.indexOf('\n'),malicious).anchor,undefined);
});
test('EPUB blank chapter IDs use one book-wide batch with exact former ambiguity and cross-paragraph decisions',()=>{
 const chapters=[{manifestId:'a',path:'Text/a.xhtml',rawSpineIndex:1,paras:['Unique opening    text','continues here.','中国字与','文字组合。','Shared phrase here.']},{manifestId:'b',path:'Text/b.xhtml',rawSpineIndex:2,paras:['Shared phrase here.','A second passage.']}];
 const cases=[['',1,'opening text continues here.'],['',1,'中国字与文字组合。'],['',1,'Shared phrase here.'],['',1,'Second passage not found.'],['',2,'A second passage.'],['a',1,'Unique opening text'],['',0,'short']];
 const rows=cases.map(([chapter_id,chapter_index,sample])=>({range:JSON.stringify([{chapter_id,chapter_index}]),sample}));
 const batch=api.duokanEpubGlobalMatches(chapters,rows,()=>true);
 for(const [chapter_id,chapter_index,sample] of cases){const range=[{chapter_id,chapter_index}];assert.deepEqual(api.duokanResolveEpub(chapters,range,sample,batch),api.duokanResolveEpub(chapters,range,sample));}
 assert.equal(batch.size,5);assert.throws(()=>api.duokanEpubGlobalMatches(chapters,rows,()=>false),/cancelled/);
});

test('migration worker receives only one verified book metadata and its rows; host cancellation discards delayed result',async()=>{
 const src=readSource('../entry/src/main/ets/service/DuokanTasks.ets').replace(/^@Concurrent\s*$/gm,'');
 const host=readSource('../entry/src/main/ets/service/DuokanImport.ets');
 const work=readSource('../entry/src/main/ets/service/DuokanBookAnalysis.ets');
 assert.doesNotMatch(host,/duokanResolveEpub\(|loadChapter\(|duokanNormalized\(/);
 assert.match(work,/loadChapter\(book,i\)/);assert.match(work,/duokanEpubGlobalMatches\(state.chapters,rows,active\)/);
 let active=true,callback,tick,allocated,cancelCount=0,workerCalls=0;
 const fakePool={Task:class{constructor(fn,...args){allocated={fn,args};}static isCanceled(){return !active;}},execute(){return new Promise(resolve=>callback=resolve);},cancel(){cancelCount++;}};
 const ctx={taskpool:fakePool,encodeLocalReadingDataV4:()=>"fixture-v4",setInterval(fn){tick=fn;return 1;},clearInterval(){},analyzeDuokanBook:async(_root,book,size,rows,reading,withAnnotations,guard)=>{workerCalls++;assert.equal(book.id,'book');assert.equal(size,123);assert.equal(rows.length,1);assert.equal(reading.position,'p');assert.equal(withAnnotations,true);assert.ok(guard());return {records:[],progressFailed:false};}};
 const runner=vm.runInNewContext(stripTypeScriptTypes(src)+'\nDuokanTasks',ctx);
 const params=['cache',{id:'book',uri:'original',chapters:[]},123,[{sourceBookId:1} ],{position:'p'},true,()=>active];
 const first=runner.resolve(...params);const raw=await allocated.fn(...allocated.args);callback(raw);assert.deepEqual(JSON.parse(JSON.stringify(await first)),{records:[],progressFailed:false});assert.equal(workerCalls,1);
 const encoding=runner.encode({}, {},()=>active);callback(allocated.fn(...allocated.args));assert.equal(await encoding,"fixture-v4");
 const second=runner.resolve(...params);active=false;tick();tick();assert.equal(cancelCount,1);callback(raw);await assert.rejects(second,/cancelled/);
});
