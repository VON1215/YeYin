import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {listeningRoleRows, normalizeListeningRoleOrder, moveListeningRoleOrder, parseListeningRoleOrder} from '../entry/src/main/ets/service/ListeningRows.ts';
const roles=['旁白','甲','乙','丙'].map((name,i)=>({name,voice:'v'+i,speed:1+i/10,gender:'',age:''}));
test('custom order is display-only, preserves canonical role index and every voice assignment',()=>{
 const original=JSON.stringify(roles);
 const rows=listeningRoleRows(roles,[],['乙','旁白','甲']);
 assert.deepEqual(rows.filter(r=>r.kind==='role').map(r=>[r.value.name,r.index]),[['乙',2],['旁白',0],['甲',1],['丙',3]]);
 assert.equal(JSON.stringify(roles),original);
});
test('order tolerates invalid input, missing names and duplicate names; new roles append',()=>{
 assert.deepEqual(parseListeningRoleOrder('bad'),[]);
 assert.deepEqual(parseListeningRoleOrder('{"x":1}'),[]);
 assert.deepEqual(parseListeningRoleOrder('["乙",123,"乙","不存在"]'),['乙','乙','不存在']);
 assert.deepEqual(normalizeListeningRoleOrder(roles,['乙','不存在','乙']),['乙','旁白','甲','丙']);
 assert.deepEqual(normalizeListeningRoleOrder(roles),roles.map(r=>r.name));
});
test('drag can move any card including narrator without mutating original order',()=>{
 const order=roles.map(r=>r.name);
 assert.deepEqual(moveListeningRoleOrder(order,0,3),['甲','乙','丙','旁白']);
 assert.deepEqual(moveListeningRoleOrder(order,3,0),['丙','旁白','甲','乙']);
 assert.deepEqual(moveListeningRoleOrder(order,-1,1),order);
 assert.deepEqual(moveListeningRoleOrder(order,0,4),order);
 assert.deepEqual(order,roles.map(r=>r.name));
});
const panel=readFileSync(new URL('../entry/src/main/ets/components/ListeningPanel.ets',import.meta.url),'utf8');
test('sort sits immediately before analysis; dedicated sort list persists only display order',()=>{
 assert.ok(panel.indexOf("id('listeningRoleSort')")<panel.indexOf("id('listeningAnalyze')"));
 assert.match(panel,/id\('listeningRoleSort'\)[\s\S]{0,500}this\.openRoleSort/);
 assert.match(panel,/LazyForEach\(this\.roleSortSource[\s\S]*?\.onMove\(/);
 assert.match(panel,/Library\.setSetting\('roleDisplayOrder:' \+ id, JSON\.stringify\(next\)\)/);
 assert.match(panel,/Library\.readSettingsPreference\('roleDisplayOrder:' \+ id/);
 assert.doesNotMatch(panel,/listeningAiAnalysisResult/);
 assert.match(panel,/if \(this\.previewPlaying\) \{\s*Text\(appUiText\('AI生成', this\.appUiLanguage\)\)/);
});
import vm from 'node:vm';
import {stripTypeScriptTypes} from 'node:module';
test('real sort handler persists a book-local preference and changes rows only after successful save',async()=>{
 const a=panel.indexOf('  private async moveRoleCard('),b=panel.indexOf('  private startEdit(',a);
 const writes=[],moves=[],replacements=[],toasts=[];
 let fail=false, release;
 const context={appUiText:v=>v,normalizeListeningRoleOrder,moveListeningRoleOrder,listeningRoleRows,Library:{async setSetting(key,value){
  writes.push([key,JSON.parse(value)]);if(fail)throw Error('write failed');await new Promise(r=>{release=r});
 }}};
 vm.runInNewContext(stripTypeScriptTypes('class Panel {'+panel.slice(a,b)+'};globalThis.Panel=Panel;'),context);
 const p=Object.assign(new context.Panel(),{book:{id:'original-test-book'},view:'sort',cast:{roles},voices:[],roleOrder:[],
  roleSortSource:{move:(...args)=>moves.push(args),replace:rows=>replacements.push(rows)},roleSource:{replace:rows=>replacements.push(rows)},
  getUIContext:()=>({getPromptAction:()=>({showToast:o=>toasts.push(o)})})});
 const pending=p.moveRoleCard(0,2);
 assert.equal(p.roleSortBusy,true);assert.deepEqual(p.roleOrder,[]);assert.equal(moves.length,0);
 await p.moveRoleCard(1,3);assert.equal(writes.length,1);
 release();await pending;
 assert.deepEqual(writes[0],['roleDisplayOrder:original-test-book',['甲','乙','旁白','丙']]);
 assert.deepEqual(p.roleOrder,['甲','乙','旁白','丙']);assert.deepEqual(moves,[[0,2]]);
 assert.equal(replacements[0].find(r=>r.value?.name==='旁白').index,0);
 fail=true;await p.moveRoleCard(2,0);
 assert.deepEqual(p.roleOrder,['甲','乙','旁白','丙']);assert.equal(moves.length,1);assert.equal(toasts.length,1);
 assert.equal(p.roleSortBusy,false);
});
