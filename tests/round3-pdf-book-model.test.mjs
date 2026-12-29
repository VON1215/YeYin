import test from 'node:test';
import assert from 'node:assert/strict';
import {PDF_MAX_SOURCE_BYTES,PDF_MAX_PAGES,PDF_MAX_TEXT_CHARS,pdfHeaderValid,pdfPageCountValid,pdfPageIndex,pdfSourceFingerprint,pdfSourceIdValid,pdfTextAvailable,pdfMetadataLabel,pdfOutlineTitle,pdfSearchQuery,pdfTextWithinLimit} from '../entry/src/main/ets/model/PdfBookModel.ts';
const bytes=s=>new TextEncoder().encode(s);
test('PDF signature checked only within bounded header and valid version line',()=>{
 assert.equal(pdfHeaderValid(bytes('%PDF-1.7\n%synthetic')),true);
 assert.equal(pdfHeaderValid(bytes('prefix\n%PDF-2.0\r\n')),true);
 for(const s of ['PK\0\0','%PDF-x.7','%PDF-1.7fake','x'.repeat(1024)+'%PDF-1.7\n'])assert.equal(pdfHeaderValid(bytes(s)),false);
});
test('fixed page identity and limits never coerce invalid/nonfinite metadata',()=>{
 assert.equal(pdfSourceIdValid('c'.repeat(64)),true);assert.equal(pdfSourceIdValid('../x'),false);
 assert.equal(pdfSourceFingerprint(100,42),'100:42');assert.equal(pdfSourceFingerprint(PDF_MAX_SOURCE_BYTES+1,42),'');assert.equal(pdfSourceFingerprint(0,42),'');
 for(const count of [0,NaN,Infinity,-1,PDF_MAX_PAGES+1,2.5])assert.equal(pdfPageCountValid(count),false);
 assert.equal(pdfPageCountValid(1),true);assert.equal(pdfPageCountValid(PDF_MAX_PAGES),true);
 assert.equal(pdfPageIndex(8,3),2);assert.equal(pdfPageIndex(-1,3),0);assert.equal(pdfPageIndex(NaN,3),0);assert.equal(pdfPageIndex(2.7,3),0);
});
test('API 20-22 never claim PDF raw text; OCR is not fabricated',()=>{
 for(const api of [20,21,22,NaN])assert.equal(pdfTextAvailable(api),false);
 assert.equal(pdfTextAvailable(23),true);assert.equal(pdfTextAvailable(26),true);
 assert.equal(pdfTextWithinLimit(''),true);assert.equal(pdfTextWithinLimit('x'.repeat(PDF_MAX_TEXT_CHARS+1)),false);
});
test('metadata labels and search inputs bounded and do not split surrogate',()=>{
 assert.equal(pdfMetadataLabel('  title\r\nexample\0 ',512),'title  example');
 assert.equal(pdfMetadataLabel('abc\ud83d\ude80',4),'abc');assert.equal(pdfOutlineTitle(' ',3),'');
 assert.equal(pdfOutlineTitle('section',2),'section');assert.equal(pdfSearchQuery('  exact query  '),'exact query');assert.equal(pdfSearchQuery('a'.repeat(257)),'');
});
