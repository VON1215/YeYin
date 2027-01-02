import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {stripTypeScriptTypes} from 'node:module';
const source=fs.readFileSync(new URL('../entry/src/main/ets/pages/ReadingRecords.ets',import.meta.url),'utf8');
function method(name){const start=source.indexOf('  private '+name);assert.ok(start>=0,name);const match=/\n  (?:private |@Builder|build\(|onPage)/g;match.lastIndex=start+3;const next=match.exec(source);return source.slice(start,next?.index??source.length);}
const tick=()=>new Promise(resolve=>setImmediate(resolve));
function harness(){
 const queries=[],deletes=[],dialogs=[],toasts=[],opens=[],updates=[];
 const library={current:undefined,setting:async(_key,fallback)=>fallback,marks(bookId){return new Promise(resolve=>queries.push({bookId,kind:'marks',resolve}));},notes(bookId){return new Promise(resolve=>queries.push({bookId,kind:'notes',resolve}));},async deleteMark(id){deletes.push(['marks',id]);},async deleteNote(id){deletes.push(['notes',id]);},async updateNoteText(bookId,id,text){updates.push([bookId,id,text]);return true;}};
 class Annotation{constructor(){this.id='';this.bookId='';this.chapter=0;this.quote='';this.text='';this.revision=0;}}
 class ReadingRecord{constructor(){this.book={};this.marks=0;this.notes=0;this.readMs=0;this.progressBp=0;}}
 const ctx={appUiText:v=>v,nativeDialogBackground:()=>undefined,nativeDialogBlur:()=>undefined,Library:library,BOOKMARK_PAGE_SENTENCE_KEY:"bookmarkPageSentenceStart",RecordAnnotation:Annotation,ReadingRecord,$r:name=>({resource:name})};
 vm.createContext(ctx);vm.runInContext(stripTypeScriptTypes('class Page{'+['closeDetails(','requestCloseDetails(','async toggleDetails(','async readDetails(','updateAnnotationCount(','async deleteAnnotation(','beginNoteEdit(','cancelNoteEdit(','async saveNoteEdit(','open(','openReaderBook('].map(method).join('\n')+'\n};globalThis.Page=Page;'),ctx);
 const p=new ctx.Page();
 const a={book:{id:'original-a'},marks:2,notes:1,readMs:20,progressBp:100},b={book:{id:'original-b'},marks:1,notes:2,readMs:30,progressBp:200};
 Object.assign(p,{records:[a,b],recordSource:{replace(){}},expandedBookId:'',expandedKind:'',expandedItems:[],detailGeneration:0,detailLoading:false,detailError:'',detailDeleting:false,pageShown:true,openingReader:false,route:{active:()=>true,push:async v=>opens.push(v)},showAnnotationSheet:false,detailRecord:undefined,detailIndex:-1,editBookId:'',editNoteId:'',editDraft:'',editError:'',editSaving:false, tv:()=>({muted:'#666',dangerText:'#900'}),getUIContext(){return{getRouter:()=>({pushUrl:v=>opens.push(v)}),getPromptAction:()=>({showDialog:()=>new Promise(resolve=>dialogs.push(resolve)),showToast:v=>toasts.push(v)})};}});
 const mark=(book,id)=>({id,bookId:book,chapter:0,quote:'original quotation'});const note=(book,id)=>({...mark(book,id),text:'original note'});
 return{p,a,b,queries,deletes,dialogs,toasts,opens,mark,note,library,updates};
}
test('only explicit continue-reading navigates; independent accessible actions open floating annotation details',()=>{
 const card=source.slice(source.indexOf('@Builder recordCard('),source.indexOf('@Builder emptyView()'));
 assert.doesNotMatch(card,/\.id\('readingRecord_' \+ index\)[^\n]*\.onClick/);
 assert.match(card,/\.id\('readingRecordMarksAction_' \+ index\)[^\n]*\.onClick\(\(\) => this.toggleDetails\(record, 'marks'\)\)/);
 assert.match(card,/\.id\('readingRecordNotesAction_' \+ index\)[^\n]*\.onClick\(\(\) => this.toggleDetails\(record, 'notes'\)\)/);
 assert.match(card,/\.id\('readingRecordContinue_' \+ index\)[^\n]*\.onClick\(\(\) => this.open\(record\)\)/);
});
test('requested book and kind only; stale asynchronous expansion and collapse cannot replace current panel',async()=>{
 const h=harness();const first=h.p.toggleDetails(h.a,'marks');const second=h.p.toggleDetails(h.b,'notes');
 assert.deepEqual(h.queries.map(q=>[q.bookId,q.kind]),[['original-a','marks'],['original-b','notes']]);
 h.queries[1].resolve([h.note('original-b','b1'),h.note('original-a','bad')]);await second;
 h.queries[0].resolve([h.mark('original-a','a1')]);await first;
 assert.equal(h.p.expandedBookId,'original-b');assert.deepEqual(Array.from(h.p.expandedItems,x=>x.id),['b1']);assert.deepEqual(h.opens,[]);assert.equal(h.library.current,undefined);
 await h.p.toggleDetails(h.b,'notes');assert.equal(h.p.expandedBookId,'');
});
test('single deletion is confirmed, scoped and updates count without navigation; canceled and obsolete selections never delete',async()=>{
 const h=harness();const opening=h.p.toggleDetails(h.a,'marks');h.queries[0].resolve([h.mark('original-a','a1'),h.mark('original-a','a2')]);await opening;
 const first=h.p.deleteAnnotation(h.a,'marks',h.p.expandedItems[0]);h.dialogs[0]({index:0});await first;assert.deepEqual(h.deletes,[]);
 const second=h.p.deleteAnnotation(h.a,'marks',h.p.expandedItems[0]);h.dialogs[1]({index:1});await tick();
 assert.deepEqual(h.deletes,[['marks','a1']]);
 h.queries[1].resolve([h.mark('original-a','a2')]);await second;
 assert.equal(h.p.records[0].marks,1);assert.equal(h.p.records[0].readMs,20);assert.deepEqual(Array.from(h.p.expandedItems,x=>x.id),['a2']);
 const third=h.p.deleteAnnotation(h.a,'marks',h.p.expandedItems[0]);const switched=h.p.toggleDetails(h.b,'notes');h.queries[2].resolve([h.note('original-b','b2')]);await switched;h.dialogs[2]({index:1});await third;
 assert.deepEqual(h.deletes,[['marks','a1']]);assert.equal(h.p.expandedBookId,'original-b');assert.deepEqual(h.opens,[]);
 h.p.open(h.b);assert.equal(h.library.current,h.b.book);assert.equal(h.opens.length,1);
});
test('note deletion is single-item, reports failure, and refreshing a reopened same panel supersedes stale query',async()=>{
 const h=harness();const initial=h.p.toggleDetails(h.b,'notes');h.queries[0].resolve([h.note('original-b','b1'),h.note('original-b','b2')]);await initial;
 h.library.deleteNote=async()=>{throw Error('original test DB failure');};
 const failed=h.p.deleteAnnotation(h.b,'notes',h.p.expandedItems[0]);h.dialogs[0]({index:1});await failed;assert.equal(h.p.records[1].notes,2);assert.equal(h.p.expandedItems.length,2);assert.equal(h.toasts.length,1);
 let finishDelete;h.library.deleteNote=id=>{h.deletes.push(['notes',id]);return new Promise(resolve=>finishDelete=resolve);};
 const deleting=h.p.deleteAnnotation(h.b,'notes',h.p.expandedItems[0]);h.dialogs[1]({index:1});await tick();
 await h.p.toggleDetails(h.b,'notes');const reopened=h.p.toggleDetails(h.b,'notes');
 finishDelete();await tick();
 h.queries[2].resolve([h.note('original-b','b2')]);await deleting;
 h.queries[1].resolve([h.note('original-b','b1'),h.note('original-b','b2')]);await reopened;
 assert.deepEqual(h.deletes,[['notes','b1']]);assert.deepEqual(Array.from(h.p.expandedItems,x=>x.id),['b2']);assert.equal(h.p.records[1].notes,1);assert.equal(h.p.records[1].marks,1);assert.equal(h.p.records[1].progressBp,200);
});
test('record annotation targets honor 44vp and aggregate all-history reading time through Library',()=>{
 for(const id of ['readingRecordMarksAction_','readingRecordNotesAction_','readingRecordContinue_'])assert.match(source,new RegExp("id\\('"+id+"' \\+ index\\)[^\\n]*height\\(44\\)"));
 assert.match(source,/readingRecordDelete_' \+ index \+ '_' \+ itemIndex\)\.width\(44\)\.height\(44\)/);
 assert.match(source,/Library\.totalReadingMs\(\)/);
 assert.match(source,/this.historyTotalKnown \? this.historyTotalMs : this.records.reduce/);
});
test('note edit only updates matching book and note text; cancel does not write; success leaves quote and anchor intact',async()=>{
 const h=harness();const opening=h.p.toggleDetails(h.b,'notes');h.queries[0].resolve([h.note('original-b','b1'),h.note('original-b','b2')]);await opening;
 const item=h.p.expandedItems[0];h.p.beginNoteEdit(h.b,item);assert.equal(h.p.editDraft,'original note');
 h.p.editDraft='discard this';h.p.cancelNoteEdit();assert.deepEqual(h.updates,[]);assert.equal(h.p.expandedItems[0].text,'original note');
 h.p.beginNoteEdit(h.b,item);h.p.editDraft='new original note';await h.p.saveNoteEdit(h.b,item);
 assert.deepEqual(h.updates,[['original-b','b1','new original note']]);assert.equal(h.p.expandedItems[0].text,'new original note');assert.equal(h.p.expandedItems[0].quote,'original quotation');assert.equal(h.p.expandedItems[0].chapter,0);assert.equal(h.p.expandedItems[1].text,'original note');assert.equal(h.p.records[1].notes,2);assert.deepEqual(h.opens,[]);
});
test('note save failure retains draft, deletion is blocked during edit, switching cannot write a different book',async()=>{
 const h=harness();const opening=h.p.toggleDetails(h.b,'notes');h.queries[0].resolve([h.note('original-b','b1')]);await opening;
 const item=h.p.expandedItems[0];h.p.beginNoteEdit(h.b,item);h.p.editDraft='failed draft';
 h.library.updateNoteText=async()=>false;await h.p.saveNoteEdit(h.b,item);assert.equal(h.p.editDraft,'failed draft');assert.equal(h.p.editNoteId,'b1');assert.ok(h.p.editError);assert.equal(h.p.expandedItems[0].text,'original note');
 await h.p.deleteAnnotation(h.b,'notes',item);assert.deepEqual(h.deletes,[]);assert.deepEqual(h.dialogs,[]);
 await h.p.toggleDetails(h.a,'marks');assert.equal(h.p.expandedBookId,'original-b');assert.equal(h.p.editDraft,'failed draft');
 h.p.cancelNoteEdit();const switched=h.p.toggleDetails(h.a,'marks');h.queries[1].resolve([h.mark('original-a','a1')]);await switched;h.p.beginNoteEdit(h.b,item);assert.equal(h.p.editNoteId,'');assert.deepEqual(h.updates,[]);
});
test('edit icon is visible only for notes and database write restricts both book and note identifiers',()=>{
 const library=fs.readFileSync(new URL('../entry/src/main/ets/service/Library.ets',import.meta.url),'utf8');
 assert.match(source,/if \(this.expandedKind === 'notes'\)[\s\S]*?name: 'square-pen', iconSize: 18[\s\S]*?readingRecordEdit_[^\n]*width\(44\)\.height\(44\)/);
 assert.match(source,/TextArea\(\{ text: this.editDraft/);assert.match(source,/maxLength\(4000\)/);
 assert.match(library,/static async updateNoteText\(bookId: string, noteId: string, text: string\)[\s\S]*?annotationRow\(tx,noteId,true,bookId\)[\s\S]*?UPDATE notes SET text=\? WHERE book_id=\? AND id=\?/);
});
test('annotations use a single independent native sheet, not an inline expansion that shifts the book list',()=>{
 const card=source.slice(source.indexOf('@Builder recordCard('),source.indexOf('@Builder annotationDetails('));
 assert.doesNotMatch(card,/this.annotationDetails\(/);
 assert.match(source,/\.bindSheet\(\$\$this.showAnnotationSheet, this.annotationDetails\(this.detailRecord, this.detailIndex\)/);
 assert.match(source,/onWillDismiss: \(action: DismissSheetAction\)[\s\S]*?this.requestCloseDetails\(\)[\s\S]*?action.dismiss\(\)/);
 assert.match(source,/keyboardAvoidMode: SheetKeyboardAvoidMode.TRANSLATE_AND_RESIZE/);
 assert.match(source,/Scroll\(this\.detailScroller\)[\s\S]*?readingRecordDetailScroll/);
 assert.match(source,/readingRecordDetailsClose/);
 assert.match(source,/maskColor: Color.Transparent, backgroundColor: Color.Transparent/);
 assert.match(source,/borderRadius\(READER_FLOATING_SHEET_RADIUS\)[\s\S]*?shadow\(\{ radius: 10/);
 assert.match(source,/bottom: READER_FLOATING_SHEET_BOTTOM/);
});
test('sheet close and back preserve draft or pending database action; cancel then dismiss without changing source notes',async()=>{
 const h=harness();const opening=h.p.toggleDetails(h.b,'notes');assert.equal(h.p.showAnnotationSheet,true);assert.equal(h.p.detailIndex,1);h.queries[0].resolve([h.note('original-b','b1')]);await opening;
 const item=h.p.expandedItems[0];h.p.beginNoteEdit(h.b,item);h.p.editDraft='draft';assert.equal(h.p.requestCloseDetails(),false);assert.equal(h.p.showAnnotationSheet,true);assert.equal(h.p.editDraft,'draft');
 h.p.cancelNoteEdit();h.p.detailDeleting=true;assert.equal(h.p.requestCloseDetails(),false);h.p.detailDeleting=false;
 assert.equal(h.p.requestCloseDetails(),true);assert.equal(h.p.showAnnotationSheet,false);assert.equal(h.p.expandedBookId,'');assert.deepEqual(h.updates,[]);assert.deepEqual(h.deletes,[]);
});

test('deleting first, middle and last visible records fills slots immediately after DB commit, before authoritative reread',async()=>{
 for(const kind of ['marks','notes'])for(const removed of [0,1,2]){
  const h=harness();const fixtures=[0,1,2].map(n=>(kind==='marks'?h.mark:h.note)('original-a','a'+n));
  const opening=h.p.toggleDetails(h.a,kind);h.queries[0].resolve(fixtures);await opening;
  const expected=fixtures.filter((_,i)=>i!==removed).map(r=>r.id);
  const deleting=h.p.deleteAnnotation(h.a,kind,h.p.expandedItems[removed]);h.dialogs[0]({index:1});await tick();
  assert.deepEqual(Array.from(h.p.expandedItems,r=>r.id),expected,'compact visible array before reread');
  assert.equal(h.p.records[0][kind],2);assert.equal(h.p.showAnnotationSheet,true);assert.equal(h.p.detailScrollClamp,true);
  const firstPublish=h.p.expandedItems;h.queries[1].resolve(fixtures.filter((_,i)=>i!==removed));await deleting;
  assert.equal(h.p.expandedItems,firstPublish,'unchanged authoritative rows do not rebind');
  assert.deepEqual(Array.from(h.p.expandedItems,r=>r.id),expected);assert.equal(h.p.detailDeleting,false);
 }
});
test('deleting sole annotation immediately activates the centered empty branch without dismissal or stale count',async()=>{
 const h=harness();const opening=h.p.toggleDetails(h.a,'marks');h.queries[0].resolve([h.mark('original-a','sole')]);await opening;
 const deleting=h.p.deleteAnnotation(h.a,'marks',h.p.expandedItems[0]);h.dialogs[0]({index:1});await tick();
 assert.equal(h.p.expandedItems.length,0);assert.equal(h.p.records[0].marks,0);assert.equal(h.p.showAnnotationSheet,true);assert.equal(h.p.detailScrollClamp,false);
 h.queries[1].resolve([]);await deleting;assert.equal(h.p.expandedItems.length,0);
});
test('shifted row keys include position, content height clamps only an out-of-range scroll offset',()=>{
 assert.match(source,/\(item: RecordAnnotation, itemIndex: number\) => item\.id \+ ':' \+ item\.revision \+ ':' \+ itemIndex/);
 assert.match(source,/Scroll\(this\.detailScroller\)/);
 assert.match(source,/\.onAreaChange\(\(_, area\) => this\.clampDetailScroll\(Number\(area\.height\)\)\)/);
 let y=100;const calls=[];const ctx={appUiText:v=>v};vm.createContext(ctx);vm.runInContext(stripTypeScriptTypes('class P{'+method('clampDetailScroll(')+'};globalThis.P=P;'),ctx);
 const p=new ctx.P();Object.assign(p,{detailScrollClamp:true,detailScrollViewportHeight:400,detailScroller:{currentOffset:()=>({yOffset:y}),scrollTo:target=>calls.push(target.yOffset)}});
 p.clampDetailScroll(700);assert.deepEqual(calls,[]);assert.equal(p.detailScrollClamp,false);
 y=380;p.detailScrollClamp=true;p.clampDetailScroll(600);assert.deepEqual(calls,[200]);assert.equal(p.detailScrollClamp,false);
 y=50;p.detailScrollClamp=true;p.clampDetailScroll(300);assert.deepEqual(calls,[200,0]);
});
