import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {stripTypeScriptTypes} from 'node:module';
import {DatabaseSync} from 'node:sqlite';
import {shelfSearchMatches} from '../entry/src/main/ets/service/ShelfSearch.ts';
import {filenameFromUriFallback} from '../entry/src/main/ets/model/BookFilenameTitle.ts';
const read=file=>readFileSync(new URL('../entry/src/main/ets/'+file,import.meta.url),'utf8');
const index=read('pages/Index.ets'),library=read('service/Library.ets');
const region=(source,start,end)=>{const a=source.indexOf(start),b=source.indexOf(end,a+start.length);assert.ok(a>=0&&b>a,start);return source.slice(a,b);};
const row=(id,title,folderUri='',uri='',author='')=>({id,title,folderUri,uri,author});
test('actual shelf root filter searches visible books in every folder; blank search preserves grouped cards',()=>{
 const methods=region(index,'  private currentBooks()', '  private markRootRefresh()')+
  region(index,'  private rootSearchRows(', '  private async refreshRootSearch(');
 const context={shelfSearchMatches,Library:{fileName:filenameFromUriFallback},groupBookIds:()=>[]};
 vm.runInNewContext(stripTypeScriptTypes('class H{'+methods+'};globalThis.H=H;'),context);
 const h=new context.H(),root=row('root','Root book'),virtual=row('v','Moon Garden'),real=row('r','Moon Garden 2'),folder=row('f','Moon Garden collection','group://1');
 Object.assign(h,{books:[root,folder],activeRoot:'',activeGroup:'',query:'Moon Garden',rootSnapshot:{books:[root,folder],groupMembers:[virtual],folderEntries:new Map(),searchBooks:[root,virtual,real]}});
 assert.deepEqual(Array.from(h.visibleBooks(),x=>x.id),['f','v','r']);
 h.query='';assert.deepEqual(Array.from(h.visibleBooks(),x=>x.id),['root','f']);
 h.query='root';assert.deepEqual(Array.from(h.visibleBooks(),x=>x.id),['root']);
 h.query='Moon Garden';h.activeRoot='real';h.books=[real];assert.deepEqual(Array.from(h.visibleBooks(),x=>x.id),['r']);
});
test('literal title, normalized punctuation/fullwidth, author and filename; no accidental title+author boundary',()=>{
 assert.ok(shelfSearchMatches('The Moon: Garden','Jane Doe','月夜_The Moon Garden.txt','the moon garden'));
 assert.ok(shelfSearchMatches('Moon Garden','Jane Doe','晨星.epub','ＭＯＯＮ　ＧＡＲＤＥＮ'));
 assert.ok(shelfSearchMatches('月夜','作者甲','星光-作者甲.epub','《月夜》'));
 assert.ok(shelfSearchMatches('月夜','作者甲','星光-作者甲.epub','作者甲'));
 assert.ok(shelfSearchMatches('月夜','作者甲','星光-作者甲.epub','星光'));
 assert.ok(!shelfSearchMatches('Moon','Garden','fixture.txt','MoonGarden'));
 assert.ok(!shelfSearchMatches('Moon','Garden','fixture.txt','《》'));
});
test('actual cross-folder SQL includes grouped visible records once and excludes hidden/pending metadata',()=>{
 const m=region(library,'  static async shelfSearchBooks(', '  static async folderTitle(');
 const sql=m.match(/querySql\('([^']+)'/)[1];
 const db=new DatabaseSync(':memory:');
 db.exec('CREATE TABLE books(id TEXT PRIMARY KEY,metadata TEXT,chapter INTEGER,paragraph INTEGER,last_read INTEGER,imported_order INTEGER,visible INTEGER);CREATE TABLE folder_books(root_uri TEXT,book_id TEXT);CREATE TABLE pending(id TEXT);');
 for (const [id,visible] of [['root',1],['virtual',1],['real',1],['removed',0]]) db.prepare('INSERT INTO books VALUES(?,?,0,0,0,0,?)').run(id,JSON.stringify({id}),visible);
 db.exec("INSERT INTO folder_books VALUES('a','real'),('b','real');INSERT INTO pending VALUES('pending')");
 assert.deepEqual(db.prepare(sql).all().map(r=>JSON.parse(r.metadata).id).sort(),['real','root','virtual']);db.close();
});
test('search catalog is lazy, snapshot-scoped, filtered with same semantics on folder return',()=>{
 assert.match(index,/snapshot\.searchBooks\s*=\s*await Library\.shelfSearchSummaries\(\)/);
 assert.match(index,/private prepareRootBacking[\s\S]*?this\.rootSearchRows\(snapshot, query\)/);
 assert.match(index,/this\.rootSnapshot === snapshot|this\.rootSnapshot !== snapshot/);
 assert.match(index,/snapshot\.searchBooks\s*=\s*snapshot\.searchBooks\.filter/);
 assert.match(index,/this\.refreshRootSearch\(\)/);
});
