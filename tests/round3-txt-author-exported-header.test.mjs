import {test} from 'node:test';import assert from 'node:assert/strict';
import {extractTxtAuthor,TXT_AUTHOR_VERSION,TXT_AUTHOR_SCAN_CHARS,TXT_AUTHOR_SCAN_LINES,txtAuthorNeedsScan} from '../entry/src/main/ets/service/TxtMetadata.ts';
test('bounded exported TXT headers: emoji-prefixed explicit byline and inline title/classification/range byline',()=>{
 const first='==========\n资料来源：https://example.invalid/\n==========\n\n📖 书名：示例作品\n👤 作者：samplePen07\n📜 字数：123456';
 const fourth='\n示例作品的名称.分类名.1-24.作者：writer2026\n\n第一章 示例';
 assert.equal(extractTxtAuthor(first),'samplePen07');assert.equal(extractTxtAuthor(fourth),'writer2026');
 assert.equal(extractTxtAuthor('✍️ 著者：sampleWriter'),'sampleWriter');
 assert.equal(extractTxtAuthor('👤 作者：\n测试笔名'),'测试笔名');
 assert.equal(extractTxtAuthor('书名：示例作品 | 作者：示例笔名'),'示例笔名');
 assert.equal(extractTxtAuthor('测试作品．分类．第1卷．作者：samplewriter'),'samplewriter');
});
test('new byline syntax remains conservative, bounded before body/heading and accepts genuine name only',()=>{
 for(const text of [
  '这是一句正文。作者：name123', '正文中的例子.句子.作者：name123',
  'https://example.invalid/1-24.作者：name123',
  '他提到了一个网站.例句.1-24.作者：name123。后来继续说。',
  '👤 编辑：samplePen07', '👤 作者：https://example.invalid',
  '作品名.分类.1-24.作者：这是一个很长且不应该被识别的句子',
  Array.from({length:9},(_,i)=>'正文句子 '+i+'。').join('\n')+'\n作品名.分类.1-24.作者：name123',
 ]) assert.equal(extractTxtAuthor(text),'',text);
 const txt='第一章 示例\n👤 作者：name123';assert.equal(extractTxtAuthor(txt,0),'');
 assert.equal(extractTxtAuthor('x'.repeat(TXT_AUTHOR_SCAN_CHARS)+'\n👤 作者：name123'),'');
 assert.equal(TXT_AUTHOR_SCAN_LINES,80);assert.equal(TXT_AUTHOR_VERSION,5);assert.equal(txtAuthorNeedsScan('txt',4),true);assert.equal(txtAuthorNeedsScan('epub',4),false);
});
