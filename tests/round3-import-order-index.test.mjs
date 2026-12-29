import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
const src=fs.readFileSync(new URL('../entry/src/main/ets/service/Library.ets',import.meta.url),'utf8');
test('import-order query uses indexed endpoint after legacy column migration, with identical ordering',t=>{
 const db=new DatabaseSync(':memory:');try{
 const sql=src.match(/CREATE INDEX IF NOT EXISTS books_imported_order ON books\(imported_order\)/)[0];
 assert(src.indexOf(sql)>src.indexOf('ALTER TABLE books ADD COLUMN imported_order'));
 const query=src.match(/SELECT COALESCE\(MAX\(imported_order\),0\) FROM books/)[0];
 db.exec('CREATE TABLE books(id TEXT PRIMARY KEY,metadata TEXT NOT NULL);ALTER TABLE books ADD COLUMN imported_order INTEGER DEFAULT 0');
 let row=db.prepare(query);assert.equal(row.get()['COALESCE(MAX(imported_order),0)'],0);
 const add=db.prepare('INSERT INTO books(id,metadata,imported_order) VALUES(?,?,?)');
 db.exec('BEGIN');for(let i=1;i<=10000;i++){add.run('b'+i,'{}',i)}db.exec('COMMIT');
 const before=db.prepare('EXPLAIN QUERY PLAN '+query).all().map(r=>r.detail).join('; ');
 let start=performance.now();for(let i=0;i<1011;i++)assert.equal(row.get()['COALESCE(MAX(imported_order),0)'],10000);const unindexed=performance.now()-start;
 db.exec(sql);db.exec(sql);const after=db.prepare('EXPLAIN QUERY PLAN '+query).all().map(r=>r.detail).join('; ');
 assert(after.includes('COVERING INDEX books_imported_order'));assert(!before.includes('books_imported_order'));
 start=performance.now();for(let i=0;i<1011;i++)assert.equal(row.get()['COALESCE(MAX(imported_order),0)'],10000);const indexed=performance.now()-start;
 add.run('next','{}',10001);assert.equal(row.get()['COALESCE(MAX(imported_order),0)'],10001);
 t.diagnostic('SQLite EXPLAIN old='+before+' new='+after+'; 1011 queries on synthetic 10000 rows '+unindexed.toFixed(2)+'ms -> '+indexed.toFixed(2)+'ms; not phone timing');
 }finally{db.close()}
});
