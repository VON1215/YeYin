import {test} from 'node:test';import assert from 'node:assert/strict';
import {shelfOrder,shelfSortMode,resolveImportOrder} from '../entry/src/main/ets/service/ShelfSort.ts';
const compare=new Intl.Collator('zh-CN',{numeric:true,sensitivity:'base'}).compare;
test('shelf sorting defaults to natural Chinese titles, always keeps books before folders, and has deterministic ties',()=>{
 const entries=[{id:'f',title:'阿',folderUri:'/a',lastRead:100},{id:'10',title:'第10册',lastRead:10},{id:'2b',title:'第2册',lastRead:1},{id:'2a',title:'第2册',lastRead:1},{id:'b',title:'白云',lastRead:5}];
 assert.equal(shelfSortMode('legacy'),'title');assert.equal(shelfSortMode('recent'),'recent');
 assert.deepEqual(shelfOrder(entries,'title',compare),['b','2a','2b','10','f']);
 assert.deepEqual(shelfOrder(entries,'title-desc',compare),['10','2a','2b','b','f']);
 assert.deepEqual(shelfOrder(entries,'recent',compare),['10','b','2a','2b','f']);
 assert.equal(entries[0].id,'f');
});
test('N52 imported order is newest-first, keeps books before folders and leaves existing modes alone',()=>{
 const entries=[{id:'old',title:'A',lastRead:900,importedOrder:1},{id:'new',title:'Z',lastRead:1,importedOrder:10},{id:'mid',title:'M',lastRead:50,importedOrder:4},{id:'f',title:'阿',folderUri:'/f',lastRead:1000,importedOrder:99},{id:'legacy',title:'L',lastRead:70}];
 assert.equal(shelfSortMode('imported'),'imported');
 assert.deepEqual(shelfOrder(entries,'imported',compare),['new','mid','old','legacy','f']);
 assert.deepEqual(shelfOrder(entries,'recent',compare),['old','legacy','mid','new','f']);
 assert.deepEqual(shelfOrder(entries,'title',compare),['old','legacy','mid','new','f']);
});
test('N52 imported mode keeps legacy ties and folders deterministic by title',()=>{
 const entries=[{id:'b',title:'B',importedOrder:0},{id:'a',title:'A',importedOrder:0},{id:'f',title:'F',folderUri:'/f',importedOrder:0},{id:'x',title:'X'}];
 assert.deepEqual(shelfOrder(entries,'imported',compare),['a','b','x','f']);
});
test('N52 import order resolution appends new books and never bumps re-imported ones',()=>{
 assert.equal(resolveImportOrder(0,0),1);
 assert.equal(resolveImportOrder(0,7),8);
 assert.equal(resolveImportOrder(3,7),3);
 assert.equal(resolveImportOrder(7,7),7);
 assert.equal(resolveImportOrder(0,-4),1);
});
