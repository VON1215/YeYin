import assert from 'node:assert/strict';
import test from 'node:test';
import { analyzeTxtV4, resolveTxtV4Anchor } from '../scripts/duokan-txt-v4.mjs';

test('all historical v4 parsers recognize a common exact UTF8 bookmark anchor', ()=>{
 const prefix='\uFEFFFirst chapter preface\r\n\r\nChapter 1\r\n  ';
 const sample='Unique bookmark location';
 const bytes=Buffer.from(prefix+sample+'\nChapter 2\nUnrelated filler','utf8');
 const analysis=analyzeTxtV4(bytes);
 assert.equal(analysis.reason,undefined);
 assert.equal(analysis.parserVersion,4);
 assert.equal(analysis.variants.length,6);
 const offset=Buffer.byteLength(prefix);
 assert.deepEqual(resolveTxtV4Anchor(analysis,[{byte_offset:offset},{byte_offset:offset}],sample).anchor,{chapter:1,paragraph:1,character:0});
 assert.equal(resolveTxtV4Anchor(analysis,[{byte_offset:offset+1},{byte_offset:offset+1}],sample).reason,'sample-mismatch-at-offset');
});
test('ambiguous samples and unsupported bytes are rejected',()=>{
 const bytes=Buffer.from('Chapter 1\nRepeated sentence\nChapter 2\nRepeated sentence','utf8');
 const analysis=analyzeTxtV4(bytes);
 assert.equal(resolveTxtV4Anchor(analysis,[{byte_offset:10},{byte_offset:10}],'Repeated sentence').reason,'sample-ambiguous');
 assert.ok(analyzeTxtV4(Buffer.from([255,254,65,0])).reason);
});
test('an independently different historical index is rejected instead of labelled parser v4',()=>{
 const bytes=Buffer.from('Chapter 1\nLine one\n\u7b2c\u4e00\u5377\u3000\u65b0\u7ae0\nUnique chapter target\nChapter 2\nClosing line','utf8');
 const analysis=analyzeTxtV4(bytes);
 assert.equal(analysis.reason,undefined);
 const syntheticTamper=structuredClone(analysis.variants[0]);
 syntheticTamper.chapters[0].end--;
 const mismatched={...analysis,variants:[syntheticTamper,...analysis.variants.slice(1)]};
 const offset=bytes.indexOf('Unique chapter target');
 assert.equal(resolveTxtV4Anchor(mismatched,[{byte_offset:offset},{byte_offset:offset}],'Unique chapter target').reason,'historical-v4-analysis-invalid');
});
test('GB18030 bytes must be character boundaries and agree with the unique source sample',()=>{
 const prefix=Buffer.concat([Buffer.from('Chapter 1\n'),Buffer.from([0xd6,0xd0,0xce,0xc4]),Buffer.from('\n  ')]);
 const sample='Unique sample at GB source';
 const bytes=Buffer.concat([prefix,Buffer.from(sample+'\nChapter 2\nEnd')]);
 const analysis=analyzeTxtV4(bytes);
 assert.equal(analysis.reason,undefined);
 assert.equal(analysis.encoding,'gb18030');
 const offset=prefix.length;
 assert.deepEqual(resolveTxtV4Anchor(analysis,[{byte_offset:offset},{byte_offset:offset}],sample).anchor,{chapter:0,paragraph:2,character:0});
 assert.equal(resolveTxtV4Anchor(analysis,[{byte_offset:11},{byte_offset:11}],sample).reason,'offset-not-character-boundary');
});
