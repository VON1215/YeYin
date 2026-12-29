import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compareNaturalTitle, shelfOrder } from '../entry/src/main/ets/service/ShelfSort.ts';
// Simulate a native provider that does not honor numeric:true.
const lexical = new Intl.Collator('zh-CN', { numeric:false, sensitivity:'base' }).compare;
const compare = (a,b) => compareNaturalTitle(a,b,lexical);
const row=(id,title,folderUri='',lastRead=0,importedOrder=0)=>({id,title,folderUri,lastRead,importedOrder});
test('title sort handles root books, root folders, and same-folder entries in both directions',()=>{
 const books=[row('10','第10册'),row('2','第2册'),row('1','第1册'),row('f10','目录10','folder10'),row('f2','目录2','folder2')];
 assert.deepEqual(shelfOrder(books,'title',lexical),['1','2','10','f2','f10']);
 assert.deepEqual(shelfOrder(books,'title-desc',lexical),['10','2','1','f10','f2']);
 assert.deepEqual(shelfOrder(books.slice(0,3),'title',lexical),['1','2','10']);
});
test('numeric runs are arbitrary-length, full-width and leading-zero equivalent, with stable ID ties',()=>{
 const books=[row('c','卷10000000000000000000000000000章'),row('b','卷9999999999999999999999999999章'),row('a','卷9章'),row('a2','卷０９章'),row('a1','卷09章')];
 assert.deepEqual(shelfOrder(books,'title',lexical),['a','a1','a2','b','c']);
 assert.deepEqual(shelfOrder(books,'title-desc',lexical),['c','b','a','a1','a2']);
 assert.equal(compare('甲2乙10','甲2乙9')>0,true);
 assert.equal(compare('甲02乙3','甲2乙3'),0);
});
test('plain Chinese and case/accent semantics use the existing collator; chronology is unchanged',()=>{
 for(const a of ['阿','张','中文','A','á','Alpha']) for(const b of ['赵','李','A','Z','a']) assert.equal(compare(a,b),lexical(a,b));
 const entries=[row('a','第10册','',5,1),row('b','第2册','',5,4),row('c','第1册','',9,1)];
 assert.deepEqual(shelfOrder(entries,'recent',lexical),['c','a','b']);
 assert.deepEqual(shelfOrder(entries,'imported',lexical),['b','a','c']);
});
test('mixed numeric/text comparator is antisymmetric and transitive for representative titles',()=>{
 const names=['甲','甲2','甲02','甲10','甲2乙10','甲2乙9','甲乙','乙','1','2','10','A1','a01','A2','A10','A','０２','卷5','卷10'];
 for(const a of names) for(const b of names) {
   assert.equal(Math.sign(compare(a,b)),Math.sign(-compare(b,a)) || 0);
   for(const c of names) if(compare(a,b)<=0&&compare(b,c)<=0) assert.ok(compare(a,c)<=0);
 }
});

