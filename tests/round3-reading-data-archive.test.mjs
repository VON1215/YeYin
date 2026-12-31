import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {stripTypeScriptTypes} from 'node:module';
import {parseReadingBackup} from '../entry/src/main/ets/model/ReadingBackup.ts';
import {parseProgressSync} from '../entry/src/main/ets/model/ProgressSync.ts';
const path=new URL('../entry/src/main/ets/model/ReadingDataArchive.ts',import.meta.url);
function load(){
 const src=fs.readFileSync(path,'utf8').replace(/^import\s+[\s\S]*?;\s*/gm,'').replace(/^export\s+/gm,'');
 const ctx={parseReadingBackup,parseProgressSync};
 vm.createContext(ctx);
 vm.runInContext(stripTypeScriptTypes(src)+'\nglobalThis.api={ReadingDataLocalMergeConflicts,ReadingDataArchive,parseReadingDataArchive,canonicalReadingDataArchive,mergeReadingDataArchives,migrateReadingBackupV1,migrateProgressSyncV1,projectReadingDataGroups,projectReadingDataAnnotations,summarizeReadingDataArchive,readingDataEntityFragments,assembleReadingDataEntityFragments};',ctx);
 return ctx.api;
}
const A='a'.repeat(64),B='b'.repeat(64),C='c'.repeat(64);
const writer1='11111111-1111-4111-8111-111111111111',writer2='22222222-2222-4222-8222-222222222222';
const rev=(n=0,w=writer1,t=1000+n)=>n?{writer:w,counter:n,time:t}:{writer:'',counter:0,time:0};
const archive=(extra={})=>({format:'yueting-reading-data',version:2,books:[],groups:[],memberships:[],rules:[],globalRulesEnabled:[],preferences:[],...extra});
const progress=(extra={})=>({chapter:1,paragraph:2,character:3,lastRead:100,readMs:60,progressBp:500,...extra});
const meta=(extra={})=>({title:'Original book',author:'Original writer',format:'txt',importOrder:1,visible:true,revision:rev(),...extra});
const book=(id=A,parserVersion=4,extra={})=>({id,parserVersion,marks:[],notes:[],...extra});
const note=(id=A+':note1',extra={})=>({id,chapter:1,paragraph:2,character:3,quote:'original quote',text:'original note',revision:rev(),deleted:false,...extra});
const mark=(id=A+':mark1',extra={})=>note(id,{text:'',...extra});
const group=(id='group-a',extra={})=>({id,name:'Original group',revision:rev(),deleted:false,...extra});
const member=(bookId=A,groupId='group-a',extra={})=>({bookId,groupId,position:0,revision:rev(),deleted:false,...extra});
const rule=(bookId='',from='old',extra={})=>({bookId,from,to:'new',position:0,revision:rev(),deleted:false,...extra});
const pref=(key='fontSize',value=24,revision=rev())=>({key,value,revision});
const plain=o=>JSON.parse(JSON.stringify(o));
test('v2 retains unread metadata, incompatible versions and unmatched rules/groups without paths',()=>{
 const api=load(),a=archive({books:[book(A,5,{metadata:meta({format:'epub'})}),book(A,4,{progress:progress(),notes:[note()]}),book(B,4,{metadata:meta({title:'Unread',visible:false})})],groups:[group()],memberships:[member(C)],rules:[rule(C,'foo',{to:''})],globalRulesEnabled:[{bookId:C,enabled:false,revision:rev()}],preferences:[pref('theme','texture-linen')]});
 const actual=plain(api.parseReadingDataArchive(JSON.stringify(a)));
 assert.deepEqual(actual.books.map(b=>[b.id,b.parserVersion]),[[A,4],[A,5],[B,4]]);
 assert.equal(actual.books[0].notes[0].text,'original note');assert.equal(actual.books[2].metadata.visible,false);
 assert.equal(actual.memberships[0].bookId,C);assert.equal(actual.rules[0].to,'');assert.equal(actual.globalRulesEnabled[0].enabled,false);
 assert.deepEqual(actual,JSON.parse(api.canonicalReadingDataArchive(actual)));
});
test('reject unknown/unsafe keys nested, nonportable preference, bad tombstone, duplicate composite identity and invalid revision',()=>{
 const api=load();
 const invalid=[
  archive({sourceUri:'file:///private/book'}),
  archive({books:[book(A,4,{metadata:{...meta(),uri:'file:///sensitive'}})]}),
  archive({books:[book(A,4,{metadata:meta({title:'file:///private/source.txt'})})]}),
  archive({books:[book(A,4,{notes:[note(A+':note1',{token:'secret'})]})]}),
  archive({books:[book(A,4,{progress:progress({lastRead:Number.MAX_SAFE_INTEGER})})]}),
  archive({books:[book(A,4),book(A,4)]}),
  archive({books:[book(A,4,{marks:[mark(),mark()]})]}),
  archive({books:[book(A,4,{notes:[note(B+':note1')]})]}),
  archive({books:[book(A,4,{notes:[note(A+':note1',{deleted:true,revision:rev(1)})]})]}),
  archive({groups:[group('https://server/key')]}),
  archive({rules:[rule('', 'same'),rule('', 'same')]}),
  archive({rules:[rule('', 'old',{regex:true})]}),
  archive({preferences:[pref('apiKey','secret')]}),
  archive({preferences:[pref('fontFamily','/local/fonts/private.ttf')]}),
  archive({preferences:[pref('theme','custom:file:///x')]}),
  archive({preferences:[pref('fontSize',99)]}),
  archive({preferences:[pref('fontSize',25,{writer:'',counter:4,time:0})]}),
  archive({memberships:[member(),member(A,'group-b')]}),
  archive({memberships:[member(A,'group-a',{deleted:true,revision:rev(1)})]}),
  archive({books:[book(A,4,{metadata:meta({author:'\ud800'})})]})
 ];
 for(const value of invalid)assert.throws(()=>api.parseReadingDataArchive(JSON.stringify(value)),/Invalid or incompatible/);
 assert.throws(()=>api.parseReadingDataArchive('x'.repeat(32*1024*1024+1)),/Invalid/);
});
test('strict UTF8 byte budget and cap 500 live literal rules per scope',()=>{
 const api=load();
 assert.throws(()=>api.parseReadingDataArchive('你'.repeat(Math.floor(32*1024*1024/3)+1)),/Invalid/);
 assert.throws(()=>api.parseReadingDataArchive(JSON.stringify(archive({rules:Array.from({length:501},(_,i)=>rule('',String(i)))}))),/Invalid/);
});
test('canonical merge commutative/idempotent/associative for revisioned entities and latest anchor max time',()=>{
 const api=load(),a=archive({books:[book(A,4,{progress:progress({lastRead:100,readMs:150}),notes:[note(A+':note1',{revision:rev(1)})]})],groups:[group('g',{revision:rev(1)})],memberships:[member(A,'g',{revision:rev(1)})],rules:[rule('', 'x',{revision:rev(1)})],preferences:[pref('fontSize',22,rev(1))]});
 const b=archive({books:[book(A,4,{progress:progress({lastRead:200,readMs:70,chapter:2}),notes:[note(A+':note1',{text:'edited',revision:rev(2)})]}),book(A,5,{metadata:meta({format:'epub'})})],groups:[group('g',{name:'Renamed',revision:rev(2)})],memberships:[member(A,'g',{position:5,revision:rev(2)})],rules:[rule('', 'x',{to:'',revision:rev(2)})],preferences:[pref('fontSize',28,rev(2))]});
 const c=archive({books:[book(B,4,{metadata:meta()})],preferences:[pref('fontSize',30,rev(3,writer2))]});
 const merge=api.mergeReadingDataArchives;const canon=api.canonicalReadingDataArchive;
 const ab=merge(a,b);assert.equal(canon(ab),canon(merge(b,a)));assert.equal(canon(ab),canon(merge(ab,ab)));assert.equal(canon(merge(ab,c)),canon(merge(a,merge(b,c))));
 assert.equal(ab.books[0].progress.chapter,2);assert.equal(ab.books[0].progress.readMs,150);assert.equal(ab.books[0].notes[0].text,'edited');assert.equal(ab.rules[0].to,'');assert.equal(ab.groups[0].name,'Renamed');assert.equal(ab.preferences[0].value,28);
});
test('scoped tombstones defeat stale records, never erase omitted books, and deliberate newer recreation wins',()=>{
 const api=load(),a=archive({books:[book(A,4,{marks:[mark(A+':mark1',{revision:rev(1)})],notes:[note(A+':note1',{revision:rev(1)})]}),book(B,4,{metadata:meta()})],groups:[group('g',{revision:rev(1)})],memberships:[member(A,'g',{revision:rev(1)})],rules:[rule('', 'x',{revision:rev(1)}),rule(A,'x',{revision:rev(1)})]});
 const tomb={deleted:true,chapter:0,paragraph:0,character:0,quote:'',text:'',revision:rev(2)};
 const b=archive({books:[book(A,4,{marks:[mark(A+':mark1',tomb)]})],groups:[group('g',{deleted:true,name:'',revision:rev(2)})],memberships:[member(A,'',{deleted:true,revision:rev(2)})],rules:[rule('', 'x',{deleted:true,to:'',position:0,revision:rev(2)})]});
 const r=api.mergeReadingDataArchives(a,b);assert.equal(r.books[0].marks[0].deleted,true);assert.equal(r.books[0].notes[0].deleted,false);assert.equal(r.books[1].id,B);assert.equal(r.rules.find(x=>x.bookId===A).deleted,false);assert.equal(api.projectReadingDataGroups(r).length,0);
 const c=archive({books:[book(A,4,{marks:[mark(A+':mark1',{revision:rev(3)})]})]});assert.equal(api.mergeReadingDataArchives(r,c).books[0].marks[0].deleted,false);
});
test('unknown legacy same ID conflicting edits refuse merge, distinct duplicate anchors retained canonically and deduped on projection',()=>{
 const api=load(),a=archive({books:[book(A,4,{notes:[note()]})]});
 const b=archive({books:[book(A,4,{notes:[note(A+':note1',{text:'different original edit'})]})]});
 assert.throws(()=>api.mergeReadingDataArchives(a,b),/conflict/i);
 const c=archive({books:[book(A,4,{marks:[mark(A+':m1'),mark(A+':m2')],notes:[note(A+':n2'),note(A+':n1')]})]});
 const clean=api.parseReadingDataArchive(JSON.stringify(c));assert.equal(clean.books[0].marks.length,2);const projection=api.projectReadingDataAnnotations(clean.books[0]);assert.equal(projection.marks.length,1);assert.equal(projection.notes.length,1);
});
test('same-name different logical group IDs preserved, deterministic disambiguation and orphan member pending',()=>{
 const api=load(),a=archive({groups:[group('g2'),group('g1')],memberships:[member(A,'g2'),member(B,'g1'),member(C,'not-yet-present')]});
 const r=api.parseReadingDataArchive(JSON.stringify(a)),g=plain(api.projectReadingDataGroups(r));assert.equal(g.length,2);assert.notEqual(g[0].name.toLowerCase(),g[1].name.toLowerCase());assert.deepEqual(g[0].bookIds,[B]);assert.deepEqual(g[1].bookIds,[A]);assert.equal(r.memberships.length,3);
});
test('legacy backup and progress v1 migrate without fabricating metadata, clocks or source state',()=>{
 const api=load();
 const settings={shelfType:'classic',mixAudio:false,volumePages:false,screenTimeout:120,animation:'none',fontSize:22,letterSpacing:0,lineSpacing:10,paragraphSpacing:14,horizontalMargin:24,verticalMargin:12,headerMargin:16,footerMargin:16,hideReadingStatusBar:true,traditional:false};
 const v1={format:'yueting-reading-backup',version:1,createdAt:1234,settings,books:[{id:A,parserVersion:4,...progress(),marks:[{id:A+':m',chapter:0,paragraph:0,character:0,quote:'x'}],notes:[]}]};
 const b=api.migrateReadingBackupV1(JSON.stringify(v1));assert.equal(b.books[0].metadata,undefined);assert.equal(b.books[0].marks[0].revision.counter,0);assert.equal(b.preferences.length,15);assert.equal(b.preferences[0].revision.time,0);
 const p=api.migrateProgressSyncV1(JSON.stringify({format:'yueting-reading-progress-sync',version:1,records:[{id:A,parserVersion:5,...progress()}]}));assert.equal(p.books[0].metadata,undefined);assert.equal(p.books[0].marks.length,0);assert.equal(api.mergeReadingDataArchives(b,p).books.length,2);
});
test('independent bounded entity fragments reassemble canonical archive with exact key validation and no duplicate identities',()=>{
 const api=load(),a=archive({books:[book(A,4,{metadata:meta(),progress:progress(),notes:[note()],marks:[mark()]}),book(A,5),book(B,4,{metadata:meta()})],groups:[group()],memberships:[member()],rules:[rule()],globalRulesEnabled:[{bookId:A,enabled:false,revision:rev()}],preferences:[pref()]});
 const fragments=api.readingDataEntityFragments(a);
 assert.equal(fragments.length,10);
 assert.equal(api.canonicalReadingDataArchive(api.assembleReadingDataEntityFragments([...fragments].reverse())),api.canonicalReadingDataArchive(a));
 assert.throws(()=>api.assembleReadingDataEntityFragments([...fragments,fragments[0]]),/Invalid/);
 assert.throws(()=>api.assembleReadingDataEntityFragments([{key:'wrong',payload:fragments[0].payload}]),/Invalid/);
 assert.ok(fragments.every(f=>Buffer.byteLength(f.payload,'utf8')<65536));
});
test('explicit revisioned progress reset blocks stale anchors, preserves max lifetime time and permits a later real read',()=>{
 const api=load(),clear=rev(5,writer1,5000);
 const a=archive({books:[book(A,4,{progress:progress({lastRead:1000,chapter:7,readMs:200})})]});
 const b=archive({books:[book(A,4,{progressReset:clear,progress:progress({chapter:0,paragraph:0,character:0,lastRead:0,readMs:100,progressBp:0})})]});
 const merged=api.mergeReadingDataArchives(a,b);assert.equal(merged.books[0].progress.chapter,0);assert.equal(merged.books[0].progress.lastRead,0);assert.equal(merged.books[0].progress.readMs,200);assert.deepEqual(plain(merged.books[0].progressReset),clear);
 const c=archive({books:[book(A,4,{progress:progress({lastRead:6000,chapter:2,readMs:250})})]});const next=api.mergeReadingDataArchives(merged,c);assert.equal(next.books[0].progress.chapter,2);assert.equal(next.books[0].progress.readMs,250);
 assert.equal(api.canonicalReadingDataArchive(api.mergeReadingDataArchives(a,api.mergeReadingDataArchives(b,c))),api.canonicalReadingDataArchive(next));
 assert.throws(()=>api.parseReadingDataArchive(JSON.stringify(archive({books:[book(A,4,{progressReset:rev()})]}))),/Invalid/);
 const fragments=api.readingDataEntityFragments(next);assert.ok(fragments.some(f=>f.key.includes('progressReset')));assert.equal(api.canonicalReadingDataArchive(api.assembleReadingDataEntityFragments(fragments)),api.canonicalReadingDataArchive(next));
});
test('v2 preserves fractional source offset produced by literal replacement anchors',()=>{
 const api=load();const source=archive({books:[book(A,4,{progress:progress({character:2.75}),marks:[mark(A+':1:2:2.75',{character:2.75})],notes:[note(A+':n',{character:1.25})]})]});
 const b=api.parseReadingDataArchive(JSON.stringify(source)).books[0];assert.equal(b.progress.character,2.75);assert.equal(b.marks[0].character,2.75);assert.equal(b.notes[0].character,1.25);
});

test('archive summary counts projected unique annotations without changing retained identities or tombstones',()=>{
 const api=load(),deleted={deleted:true,chapter:0,paragraph:0,character:0,quote:'',text:'',revision:rev(2)};
 const input=archive({books:[book(A,4,{marks:[mark(A+':m1'),mark(A+':m2'),mark(A+':m3',{character:4}),mark(A+':md',deleted)],notes:[note(A+':n1'),note(A+':n2'),note(A+':n3',{text:'different note'}),note(A+':nd',deleted)]}),book(A,5,{marks:[mark(A+':m4')]}),book(B,4,{marks:[mark(B+':m1')]})]});
 const before=api.canonicalReadingDataArchive(input),summary=api.summarizeReadingDataArchive(input);
 assert.equal(summary.marks,4);assert.equal(summary.notes,2);assert.equal(summary.tombstones,2);assert.equal(summary.books,3);
 assert.equal(api.canonicalReadingDataArchive(input),before);
});
test('legacy snapshot createdAt never promotes stale progress or annotations over actual newer revisions; missing data supplements only',()=>{
 const api=load();
 const old={format:'yueting-reading-backup',version:1,createdAt:9999999,books:[
  {id:A,parserVersion:4,...progress({lastRead:100,chapter:4,readMs:80}),marks:[{id:A+':mark1',chapter:1,paragraph:0,character:0,quote:'old'}],notes:[{id:A+':note1',chapter:1,paragraph:0,character:0,quote:'old',text:'stale'}]},
  {id:B,parserVersion:4,...progress({lastRead:80}),marks:[],notes:[]}]};
 const newest=archive({books:[book(A,4,{progress:progress({lastRead:200,chapter:0,readMs:60}),marks:[mark(A+':mark1',{chapter:0,paragraph:0,character:0,quote:'',revision:rev(3,writer1,300),deleted:true})],notes:[note(A+':note1',{text:'latest edit',revision:rev(2,writer1,200)})]})]});
 const migrated=api.migrateReadingBackupV1(JSON.stringify(old));
 for(const [left,right] of [[newest,migrated],[migrated,newest]]){
  const result=plain(api.mergeReadingDataArchives(left,right));const a=result.books.find(b=>b.id===A);
  assert.equal(a.progress.lastRead,200);assert.equal(a.progress.chapter,0);assert.equal(a.progress.readMs,80);
  assert.equal(a.marks[0].deleted,true);assert.equal(a.notes[0].text,'latest edit');
  assert.ok(result.books.some(b=>b.id===B),'omitted independent older book survives as supplement');
 }
});

test('tombstone-only archive survives canonical export/parse and suppresses older groups, memberships and rules in either merge direction',()=>{
 const api=load();
 const stale=archive({groups:[group('g',{revision:rev(1)})],memberships:[member(A,'g',{revision:rev(1)})],rules:[rule('','x',{revision:rev(1)})]});
 const deleted=archive({groups:[group('g',{deleted:true,name:'',revision:rev(2)})],memberships:[member(A,'',{deleted:true,revision:rev(2)})],rules:[rule('','x',{deleted:true,to:'',position:0,revision:rev(2)})]});
 const restored=api.parseReadingDataArchive(api.canonicalReadingDataArchive(deleted));
 const summary=api.summarizeReadingDataArchive(restored);
 assert.equal(summary.tombstones,3);assert.equal(summary.books,0);assert.equal(summary.groups,0);assert.equal(summary.memberships,0);assert.equal(summary.rules,0);
 for(const [left,right] of [[restored,stale],[stale,restored]]){
  const result=api.mergeReadingDataArchives(left,right);
  assert.equal(result.groups[0].deleted,true);assert.equal(result.memberships[0].deleted,true);assert.equal(result.rules[0].deleted,true);
  assert.equal(api.projectReadingDataGroups(result).length,0);
 }
});

test('explicit local merge preserves only conflicting entities, accepts newer and independent records, and strict network still rejects',()=>{
 const api=load(),a=archive({books:[book(A,4,{metadata:meta(),progress:progress(),notes:[note(),note(A+':n2',{revision:rev(1)})]})],groups:[group('g')],memberships:[member(A,'g')],rules:[rule('','same')],globalRulesEnabled:[{bookId:A,enabled:false,revision:rev(1,writer1,1000)}]});
 const b=archive({books:[book(A,4,{metadata:meta({title:'Diverged'}),progress:progress({chapter:2,readMs:90}),notes:[note(A+':note1',{text:'conflict'}),note(A+':n2',{text:'Updated',revision:rev(2)}),note(A+':n3',{chapter:2})]}),book(B,4,{metadata:meta()})],groups:[group('g',{name:'Diverged'}),group('g2')],memberships:[member(A,'g2'),member(B,'g2')],rules:[rule('','same',{to:'diverged'}),rule('','other')],globalRulesEnabled:[{bookId:A,enabled:true,revision:rev(1,writer2,1000)}]});
 assert.throws(()=>api.mergeReadingDataArchives(a,b),/conflict/i);
 const conflicts=new api.ReadingDataLocalMergeConflicts();const r=api.mergeReadingDataArchives(a,b,conflicts);
 assert.equal(conflicts.conflicts,7);assert.equal(r.books[0].metadata.title,'Original book');assert.equal(r.books[0].progress.chapter,1);assert.equal(r.books[0].progress.readMs,90);
 assert.equal(r.books[0].notes.find(n=>n.id===A+':note1').text,'original note');assert.equal(r.books[0].notes.find(n=>n.id===A+':n2').text,'Updated');assert.equal(r.books[0].notes.length,3);assert.equal(r.books.length,2);
 assert.equal(r.groups.find(g=>g.id==='g').name,'Original group');assert.equal(r.groups.length,2);assert.equal(r.memberships.find(m=>m.bookId===A).groupId,'g');assert.equal(r.memberships.length,2);assert.equal(r.rules.find(x=>x.from==='same').to,'new');assert.equal(r.rules.length,2);assert.equal(r.globalRulesEnabled[0].enabled,false);
 const again=new api.ReadingDataLocalMergeConflicts();assert.equal(api.canonicalReadingDataArchive(api.mergeReadingDataArchives(r,b,again)),api.canonicalReadingDataArchive(r));assert.equal(again.conflicts,7);
});
test('local equal-time same payload is not conflict; same-writer newer revision accepted; reused writer counter cannot overwrite',()=>{
 const api=load(),a=archive({groups:[group('g',{revision:rev(1,writer1,1000)}),group('g2',{revision:rev(1,writer1,1000)}),group('g3',{revision:rev(1,writer1,1000)})]});
 const b=archive({groups:[group('g',{revision:rev(1,writer2,1000)}),group('g2',{name:'New',revision:rev(2,writer1,1000)}),group('g3',{name:'Invalid newer',revision:rev(1,writer1,2000)})]});
 const c=new api.ReadingDataLocalMergeConflicts(),r=api.mergeReadingDataArchives(a,b,c);
 assert.equal(c.conflicts,1);assert.equal(r.groups[0].name,'Original group');assert.equal(r.groups[1].name,'New');assert.equal(r.groups[2].name,'Original group');assert.throws(()=>api.mergeReadingDataArchives(a,b),/conflict/);
});
test('exact same zero revisions at realistic 4052-mark/48-note scale preserve each conflicting payload and import independent/newer rows',()=>{
 const api=load(),marks=Array.from({length:4052},(_,i)=>mark(A+':fixture-mark-'+i,{chapter:0,paragraph:i,character:0,quote:'local marker'})),
 notes=Array.from({length:48},(_,i)=>note(A+':fixture-note-'+i,{chapter:0,paragraph:i,character:1,text:'local note'}));
 const incomingMarks=marks.map((m,i)=>({...m,quote:i===0?m.quote:'different incoming marker'}));
 const incomingNotes=notes.map((n,i)=>({...n,text:i===0?n.text:'different incoming note'}));
 incomingNotes[1].revision=rev(1);incomingNotes[1].text='verifiably newer note';
 incomingMarks.push(mark(A+':independent-mark',{chapter:0,paragraph:5000,character:0}));
 incomingNotes.push(note(A+':independent-note',{chapter:0,paragraph:5000,character:1}));
 const left=archive({books:[book(A,4,{marks,notes})]}),right=archive({books:[book(A,4,{marks:incomingMarks,notes:incomingNotes})]});
 assert.throws(()=>api.mergeReadingDataArchives(left,right),/conflict/);
 const c=new api.ReadingDataLocalMergeConflicts(),r=api.mergeReadingDataArchives(left,right,c).books[0];
 assert.equal(c.conflicts,4051+46);assert.equal(r.marks.length,4053);assert.equal(r.notes.length,49);assert.equal(r.marks.find(m=>m.id===A+':fixture-mark-2').quote,'local marker');assert.equal(r.notes.find(n=>n.id===A+':fixture-note-2').text,'local note');assert.equal(r.notes.find(n=>n.id===A+':fixture-note-1').text,'verifiably newer note');
});
test('exact same nonzero writer/counter/time conflicting note or mark preserves local and no whole-book rejection',()=>{
 const api=load(),revision=rev(7,writer2,2500);
 const a=archive({books:[book(A,4,{marks:[mark(A+':m',{revision})],notes:[note(A+':n',{revision})]})]}),
 b=archive({books:[book(A,4,{marks:[mark(A+':m',{quote:'other quote',revision})],notes:[note(A+':n',{text:'other note',revision}),note(A+':extra')]})]});
 assert.throws(()=>api.mergeReadingDataArchives(a,b),/conflict/);
 const c=new api.ReadingDataLocalMergeConflicts(),r=api.mergeReadingDataArchives(a,b,c).books[0];assert.equal(c.conflicts,2);assert.equal(r.marks[0].quote,'original quote');assert.equal(r.notes.find(n=>n.id===A+':n').text,'original note');assert.equal(r.notes.length,2);
});