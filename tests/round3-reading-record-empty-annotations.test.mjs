import test from 'node:test';
import assert from 'node:assert/strict';
import { readUiContractSource as readFileSync } from './ui-contract-source.mjs';
const source=readFileSync(new URL('../entry/src/main/ets/pages/ReadingRecords.ets',import.meta.url),'utf8');
const details=source.slice(source.indexOf('@Builder annotationDetails('),source.indexOf('@Builder emptyView('));
test('R3 empty bookmark or note panel centres its label in exactly the normal remaining content area',()=>{
 const a=details.indexOf('if (!this.detailLoading && !this.detailError && !this.expandedItems.length)'),b=details.indexOf('Scroll(this.detailScroller)',a);
 assert.ok(a>=0&&b>a,'empty layout is gated only after a successful read and before the scroll list');
 const empty=details.slice(a,b);
 assert.match(empty,/Text\(this\.expandedKind === 'marks' \? '暂无书签' : '暂无笔记'\)/);
 assert.match(empty,/textAlign\(TextAlign\.Center\)/);
 assert.match(empty,/id\('readingRecordDetailEmpty'\)[\s\S]{0,160}layoutWeight\(1\)[\s\S]{0,160}justifyContent\(FlexAlign\.Center\)[\s\S]{0,160}alignItems\(HorizontalAlign\.Center\)/);
 assert.doesNotMatch(empty,/\.height\(/);
});
test('R3 annotation sheet keeps header and normal scroll/layout, loading/error and edit/delete controls',()=>{
 assert.match(details,/id\('readingRecordDetailsClose'\)/);
 assert.match(details,/Scroll\(this\.detailScroller\)[\s\S]*id\('readingRecordDetailScroll'\)\.layoutWeight\(1\)\.width\('100%'\)\.scrollBar\(BarState\.Off\)/);
 assert.match(details,/if \(this\.detailLoading\)/);assert.match(details,/else if \(this\.detailError\)/);
 assert.match(details,/this\.beginNoteEdit\(record, item\)/);assert.match(details,/this\.deleteAnnotation\(record, this\.expandedKind, item\)/);
 assert.match(details,/border\(\{ width: 0\.5, color: this\.tv\(\)\.border \}\)\.borderRadius\(READER_FLOATING_SHEET_RADIUS\)/);
 assert.match(source,/height: '80%'/);
});
test('R3 nonempty annotation rows align to content top so deletion fills its old slot, not a recentered block',()=>{
 const s=details.split('\n').find(line=>line.includes("id('readingRecordDetailScroll')"));
 assert.ok(s);
 assert.match(s,/align\(Alignment\.TopStart\)/);
 const empty=details.slice(details.indexOf("if (!this.detailLoading && !this.detailError && !this.expandedItems.length)"),details.indexOf('Scroll(this.detailScroller)'));
 assert.match(empty,/justifyContent\(FlexAlign\.Center\)/);
 assert.doesNotMatch(empty,/Alignment\.TopStart/);
});
