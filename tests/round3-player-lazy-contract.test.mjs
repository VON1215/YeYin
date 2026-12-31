import { managedVoices } from '../entry/src/main/ets/service/VoiceManagement.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PlayerParagraphStore, toPlayerSentences, playerSentenceIndex } from '../entry/src/main/ets/service/PlayerView.ts';
const { playerParagraphRenderKey }=await import('../entry/src/main/ets/service/PlayerView.ts');
const { listeningRoleRenderKey, listeningVoiceRows }=await import('../entry/src/main/ets/service/ListeningRows.ts').catch(()=>({}));

test('R3-7: lazy row keys change only for highlighted paragraphs, and chapter replacement invalidates stale text', () => {
 const segments = [0,0,1,2].map((paragraph,index)=>({paragraph,start:paragraph===0?index*4:0,text:'word',role:'narrator',dialogue:false}));
 const source = toPlayerSentences(segments); const store = new PlayerParagraphStore();
 store.replace(source,0); const keys=()=>store.rows.map(playerParagraphRenderKey); let first=keys();
 assert.deepEqual(store.setActive(1),[0]); let next=keys();
 assert.notEqual(first[0],next[0]); assert.deepEqual(first.slice(1),next.slice(1));
 first=next; assert.deepEqual(store.setActive(2),[0,1]); next=keys();
 assert.notEqual(first[0],next[0]); assert.notEqual(first[1],next[1]); assert.equal(first[2],next[2]);
 first=next; assert.deepEqual(store.setActive(2),[]); assert.deepEqual(keys(),first);
 store.replace(source,2); assert.ok(keys().every((key,index)=>key!==first[index]));
});
test('R3-7: selected role row keys change for edited speed/voice but not untouched role', () => {
 const role={name:'Reader',gender:'',age:'',voice:'voice:a',speed:1};
 assert.equal(listeningRoleRenderKey(role,0),listeningRoleRenderKey({...role},0));
 assert.notEqual(listeningRoleRenderKey(role,0),listeningRoleRenderKey({...role,speed:1.3},0));
 assert.notEqual(listeningRoleRenderKey(role,0),listeningRoleRenderKey({...role,voice:'voice:b'},0));
 assert.notEqual(listeningRoleRenderKey(role,0),listeningRoleRenderKey(role,1));
});
test('R3-7: one voice source keeps management order, filtered voices and empty state with unique keys', () => {
 const voices=[{id:'one',name:'Calm Pine',description:'clear',group:'',provider:'local'},{id:'two',name:'Sunny Vale',description:'warm',group:'',provider:'openai'},{id:'three',name:'Another',description:'clear',group:'Cloud',provider:'plugin'}];
 let rows=listeningVoiceRows(voices,'');
 assert.deepEqual(rows.map(row=>[row.kind,row.value?.id]),[['voice','one'],['voice','two'],['voice','three']]);
 assert.equal(new Set(rows.map(row=>row.key)).size,rows.length);
 rows=listeningVoiceRows(voices,' CLEAR ');
 assert.deepEqual(rows.map(row=>[row.kind,row.value?.id]),[['voice','one'],['voice','three']]);
 assert.deepEqual(listeningVoiceRows(voices,'no match').map(row=>row.kind),['empty']);
});
test('R3-7: the actual UI consumes the key and single lazy source rather than stale active keys or multiple loops', () => {
 const player=readFileSync(new URL('../entry/src/main/ets/pages/Player.ets',import.meta.url),'utf8');
 assert.match(player,/\(paragraph: PlayerParagraph\) =>[^\n]*playerParagraphRenderKey\(paragraph\)/);
 const panel=readFileSync(new URL('../entry/src/main/ets/components/ListeningPanel.ets',import.meta.url),'utf8');
 const picker=panel.slice(panel.indexOf('@Builder voiceView()'),panel.indexOf('@Builder roleEditor()'));
 assert.equal((picker.match(/LazyForEach\(/g)||[]).length,1);
 assert.match(picker,/row\.key/);
 assert.match(panel,/listeningRoleRows\(/);
});
test('R3-7: source coordinate lookup preserves contiguous, gap and beyond-end anchors', () => {
 const segments=[{paragraph:0,start:2,text:'abc',role:'n',dialogue:false},{paragraph:0,start:8,text:'def',role:'n',dialogue:false},{paragraph:2,start:3,text:'ghi',role:'n',dialogue:false}];
 const rows=toPlayerSentences(segments);
 for(const [paragraph,character,index] of [[0,0,0],[0,3,0],[0,5,1],[0,7,1],[0,9,1],[0,11,2],[1,20,2],[2,2,2],[2,4,2],[5,99,2]]) assert.equal(playerSentenceIndex(rows,paragraph,character),index);
});

test('role voice picker follows management order after interleaved provider reorder, excluding disabled/hidden voices',()=>{
 const voices=[
  {id:'system:13',name:'System',provider:'system',group:'System',description:'clear',voiceId:'13'},
  {id:'custom:one',name:'Custom',provider:'openai',group:'Custom',description:'clear',voiceId:'one'},
  {id:'plugin:one',name:'Plugin',provider:'plugin',group:'Plugin',description:'clear',voiceId:'one'},
  {id:'local:one',name:'Local',provider:'local',group:'Local',description:'warm',voiceId:'one'},
  {id:'plugin:two',name:'Disabled',provider:'plugin',group:'Plugin',description:'clear',voiceId:'two'},
  {id:'plugin:hidden',name:'Hidden',provider:'plugin',group:'Plugin',description:'clear',voiceId:'hidden'}
 ];
 const profiles=[{id:'plugin:two',enabled:false},{id:'plugin:hidden',hidden:true}];
 const order=['plugin:one','custom:one','plugin:two','local:one','system:13','plugin:hidden'];
 const management=managedVoices(voices,profiles,order);
 const enabled=management.filter(v=>v.enabled);
 assert.deepEqual(enabled.map(v=>v.id),['plugin:one','custom:one','local:one','system:13']);
 const ids=(q)=>listeningVoiceRows(enabled,q).filter(r=>r.kind==='voice').map(r=>r.value.id);
 assert.deepEqual(ids(''),enabled.map(v=>v.id));
 assert.deepEqual(ids(' CLEAR '),enabled.filter(v=>v.description==='clear').map(v=>v.id));
});
