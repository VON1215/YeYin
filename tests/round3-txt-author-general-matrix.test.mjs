import {test} from 'node:test';
import assert from 'node:assert/strict';
import {extractTxtAuthor,TXT_AUTHOR_SCAN_CHARS,TXT_AUTHOR_SCAN_LINES} from '../entry/src/main/ets/service/TxtMetadata.ts';
import {chapterHeadings} from '../entry/src/main/ets/service/TxtStructure.ts';
const scan = text => extractTxtAuthor(text, chapterHeadings(text)[0]?.offset ?? -1);

test('TXT byline matrix recognizes independent metadata variations, not particular names or books', () => {
 const forms = [
  name => `作者：${name}`, name => `作 者 : ${name}`,
  name => `作品作者：${name}`, name => `Author: ${name}`,
  name => `✍️ 作者：${name}`, name => `作者\r\n\r\n${name}`,
  name => `《合成书名》 作者：${name}`, name => `${name} 著`,
  name => `书名：合成书名 | 作者：${name}`,
  name => `合成书名.短篇.1-8.作者：${name}`,
  name => `作者：${name}[第2卷][已完结]`,
 ];
 for (const name of ['林舟','青禾','Alice North','sampleInk42','ink_fox7','ink-fox']) {
  for (const form of forms) assert.equal(scan(form(name)),name,form(name));
 }
 assert.equal(scan('作者：林舟、许禾'),'林舟、许禾');
 assert.equal(scan('作者：inkfox（青禾）'),'inkfox（青禾）');
});

test('TXT byline matrix rejects ambiguous body, URLs, translators, unlabelled names and bounds the scan', () => {
 for (const text of [
  '林舟', '作者是故事里的一个称谓。', '编辑：林舟', '译者：林舟',
  '作者：https://example.invalid', '作者：20261226', '作者：someone@example.invalid',
  '作者：This is an unsigned document', '作者：the', '作者：unknown',
  '这里的一段话。作者：林舟', '合成书名.分类.作者：林舟',
  '第一章 纸船\n作者：林舟', 'Chapter 1: Example\nAuthor: Alice North',
  Array.from({length:TXT_AUTHOR_SCAN_LINES},()=> '普通说明文字。').join('\n')+'\n作者：林舟',
  'x'.repeat(TXT_AUTHOR_SCAN_CHARS)+'\n作者：林舟',
 ]) assert.equal(scan(text),'',text);
});

test('explicit metadata supports numeric handles, exact role labels, multiple authors and known unknown/status fields',()=>{
 for(const [text,want] of [
 ['著：林舟','林舟'],['著:\n青禾','青禾'],['AUTHOR: INK42','INK42'],['作者：7ink','7ink'],['作者：墨7','墨7'],['作者：A7','A7'],
 ['作者：林舟/许禾','林舟、许禾'],['Author: Jane North & Mark Stone','Jane North、Mark Stone'],['作者：林舟 ／ sample7','林舟、sample7'],
 ['书名：春山；作者：林舟','林舟'],['春山.txt | 作者：林舟','林舟'],['春山.epub - 作者：林舟','林舟'],
 ['作者：不详',''],['作者：未知',''],['作者：佚名','佚名'],['作者：林舟 wrote',''],['作者：林舟（已完结）','林舟'],['作者：林舟 (连载中)','林舟'],
 ['作者：12345',''],['作者：这是第1章',''],['作者：现在已经更新20章',''],['作者：林舟 / unknown',''],['作者：林舟 / https://example.invalid',''],['作者：林舟 & 这是无效的句子',''],
 ['春山 作者：林舟',''],['这里有一段话；作者：林舟',''],['这是一句故事 - 作者：林舟',''],['https://example.invalid/a.txt | 作者：林舟',''],['第一章 示例\n著：林舟',''],
 ]) assert.equal(scan(text),want,text);
});
