import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isChapterHeading, chapterHeadings, paragraphSlices } from '../entry/src/main/ets/service/TxtStructure.ts';

test('prose mentioning numbered films or parts is not a chapter heading', () => {
  for (const line of ['第一部电影，是今年上映的作品。', '第二部电影，是另一本小说的改编。', '第一部：《山间来信》，是她推荐给我的电影，', '第二部：《远方》，讲的是后来发生的事。', '第三章已经读完了。']) {
    assert.equal(isChapterHeading(line), false, line);
  }
});
test('real Chinese and English chapter and volume headings retain their title and source offset', () => {
  for (const line of ['第一章：起点', '第32章 最长的电影', '第３２章：新的一页', '第十章你好，世界', '第一部：山间来信', '第二卷 春风', '楔子', 'Chapter 12: The wind']) { assert.equal(isChapterHeading(line), true, line); }
  const source = '\ufeff\r\n　　第一章：起点\r\n正文。\n第一部电影，是春天上映的作品。\n\n第二章 远方\n后续正文。';
  const headings = chapterHeadings(source);
  assert.deepEqual(headings.map(hit => hit.title), ['第一章：起点', '第二章 远方']);
  for (const hit of headings) assert.equal(source.substring(hit.offset).split('\n')[0].trim(), hit.title);
});
test('paragraph source offsets survive indentation, CRLF, blank lines and long-line chunks', () => {
  const source = '\ufeff\r\n　　山路通向远方。\r\n\r\n  ' + '春风'.repeat(610) + '\n';
  const slices = paragraphSlices(source);
  assert.equal(slices.length, 3);
  for (const slice of slices) assert.equal(source.substring(slice.offset, slice.offset + slice.text.length), slice.text);
  assert.equal(slices.slice(1).map(slice => slice.text).join(''), '春风'.repeat(610));
});
