import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { extractTxtAuthor, TXT_AUTHOR_VERSION } from '../entry/src/main/ets/service/TxtMetadata.ts';
import { chapterHeadings, isChapterHeading } from '../entry/src/main/ets/service/TxtStructure.ts';

test('explicit metadata accepts ordinary web pseudonyms, preserving exact case and not accepting body prose',()=>{
 for (const [line,expected] of [
  ['作品作者：hhkdesu','hhkdesu'], ['作品作者：'+String.fromCharCode(10)+'hhkdesu','hhkdesu'], ['作者：hhkdesu','hhkdesu'], ['《原创测试》 作者: hhkdesu','hhkdesu'],
  ['Author: hhkdesu','hhkdesu'], ['作者：\n\nhhkdesu','hhkdesu'],
  ['hhkdesu 著','hhkdesu'], ['作者：cyber_ink42','cyber_ink42'],
  ['Author: ink-fox','ink-fox'], ['作者：ink.fox','ink.fox'],
  ['Author: the',''], ['Author: unknown',''], ['Author: john wrote the story',''],
  ['Author: https://example.com',''], ['Author: someone@example.com',''],
  ['作者：20261226',''], ['hhkdesu',''], ['第一章 正文\n作者：hhkdesu','']
 ]) {
  const heading=chapterHeadings(line)[0]; assert.equal(extractTxtAuthor(line,heading?.offset ?? -1),expected,line);
 }
 assert.equal(TXT_AUTHOR_VERSION,5);
});

function oldHeadings(text,startsAtLineBoundary=true){
 const out=[];const lines=/(^|\n)([^\n]{1,80})(?=\n|$)/g;let match;
 while ((match=lines.exec(text))) if ((startsAtLineBoundary||match[1].length>0||match.index>0)&&isChapterHeading(match[2])) out.push({offset:match.index+match[1].length,title:match[2].trim()});
 return out;
}

test('linear chapter scan exactly matches prior headings and character offsets; covers CRLF and overlong lines',()=>{
 const lines=['',' ', '第一章 开端','  第二章 路\r','Chapter 9: Wind','第一部电影很长。','正文'.repeat(60),'x'.repeat(100000),'Chapter 10','  '.repeat(38)+'第十一章','楔子','尾声','后记','\ufeff','第22章 尾','第99章 '+ 'a'.repeat(80)];
 for(let k=0;k<lines.length;k++){
  const ordered=lines.slice(k).concat(lines.slice(0,k));
  for (const sep of ['\n','\r\n']) for (const boundary of [true,false]) {
   const text=ordered.join(sep); assert.deepEqual(chapterHeadings(text,boundary).map(x=>({offset:x.offset,title:x.title})),oldHeadings(text,boundary));
  }
 }
 const parser=readFileSync(new URL('../entry/src/main/ets/service/TxtStructure.ts',import.meta.url),'utf8');
 const scan=parser.slice(parser.indexOf('export function chapterHeadings'),parser.indexOf('export function txtChapterRanges'));
 assert.match(scan,/text\.indexOf\('\\n'/);
 assert.doesNotMatch(scan,/lines\.exec\(/);
});
test('standalone bounded author scan is exposed via taskpool without re-indexing',()=>{
 const parser=readFileSync(new URL('../entry/src/main/ets/service/BookParsing.ets',import.meta.url),'utf8');
 const tasks=readFileSync(new URL('../entry/src/main/ets/service/BookTasks.ets',import.meta.url),'utf8');
 const operation=parser.match(/export function scanTxtAuthor\(uri: string[^\n]*\{([\s\S]+?)\n\}/)?.[1];
 assert.ok(operation);
 assert.match(operation,/txtAuthorFromHead\(/);
 assert.doesNotMatch(operation,/contentId\(|scanTxt\(/);
 assert.match(tasks,/workerTxtAuthor\(uri: string\)/);
 assert.match(tasks,/static async txtAuthor\(uri: string\)/);
});