import {test} from 'node:test';
import assert from 'node:assert/strict';
import { readUiContractSource as readFileSync } from './ui-contract-source.mjs';
import {ANNOTATION_ACTION_GAP,ANNOTATION_ROW_TRAILING,ANNOTATION_RECORD_SHEET_TRAILING,ANNOTATION_RECORD_HEADER_COMPENSATION} from '../entry/src/main/ets/model/AnnotationRowLayout.ts';
const root=new URL('../entry/src/main/ets/pages/',import.meta.url);
const reader=readFileSync(new URL('Reader.ets',root),'utf8');
const records=readFileSync(new URL('ReadingRecords.ets',root),'utf8');
test('both annotation surfaces gain 16vp text width and move the deletion center 10vp nearer right, without shrinking 44vp targets',()=>{
 for(const width of [300,360,540]){
   const oldReader=width-12-12-8-44,newReader=width-12-ANNOTATION_ROW_TRAILING-ANNOTATION_ACTION_GAP-44;
   const oldRecords=width-12-12-8-4-8-44,newRecords=width-12-ANNOTATION_RECORD_SHEET_TRAILING-8-ANNOTATION_ROW_TRAILING-ANNOTATION_ACTION_GAP-44;
   assert.equal(newReader-oldReader,16);assert.equal(newRecords-oldRecords,16);
 }
 assert.equal(12-ANNOTATION_ROW_TRAILING,10);
 assert.equal(12+4-(ANNOTATION_RECORD_SHEET_TRAILING+ANNOTATION_ROW_TRAILING),10);
 assert.equal(ANNOTATION_RECORD_SHEET_TRAILING+ANNOTATION_RECORD_HEADER_COMPENSATION,12);
});
test('reader bookmark and note rows retain weighted text, chapter labels, exact jump and confirmed 44vp delete target',()=>{
 const rows=reader.slice(reader.indexOf('List({ initialIndex: this.savedDirectoryIndex(1'),reader.indexOf("}.id('directoryContents_2')"));
 assert.equal((rows.match(/Row\(\{ space: ANNOTATION_ACTION_GAP \}\)/g)||[]).length,2);
 assert.equal((rows.match(/right: ANNOTATION_ROW_TRAILING/g)||[]).length,2);
 for(const id of ['mark','note'])assert.match(rows,new RegExp('width\\(44\\).height\\(44\\)[^\n]*this.deleteDirectoryEntry\\('+id+'\\.id'));
 assert.match(rows,/this\.directoryNoteChapterLabel\(note\)/);
 assert.match(rows,/Text\(note\.quote\)[\s\S]*Text\(note\.text\)[\s\S]*layoutWeight\(1\)/);
});
test('reading record panel retains note edit, deletion, chapter labels and theme while extending row toward sheet edge',()=>{
 const panel=records.slice(records.indexOf('@Builder annotationDetails('),records.indexOf('@Builder emptyView('));
 assert.match(panel,/Row\(\{ space: ANNOTATION_ACTION_GAP \}\)/);
 assert.match(panel,/right: ANNOTATION_ROW_TRAILING/);assert.match(panel,/right: ANNOTATION_RECORD_SHEET_TRAILING/);
 assert.equal((panel.match(/right: ANNOTATION_RECORD_HEADER_COMPENSATION/g)||[]).length,2);
 for(const id of ['readingRecordEdit_','readingRecordDelete_'])assert.match(panel,new RegExp("id\\('"+id+"'[^\n]*width\\(44\\).height\\(44\\)"));
 assert.match(panel,/this\.beginNoteEdit\(record, item\)/);assert.match(panel,/this\.deleteAnnotation\(record, this.expandedKind, item\)/);
 assert.match(panel,/Text\('第 ' \+ \(item\.chapter \+ 1\) \+ ' 章'\)/);
 assert.match(panel,/Text\(item\.quote\)[\s\S]*layoutWeight\(1\)/);
});
