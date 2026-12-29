import { chapterHeadings, isChapterHeading } from '../entry/src/main/ets/service/TxtStructure.ts';
function old(text) {const found=[];const lines=/(^|\n)([^\n]{1,80})(?=\n|$)/g;let match;while((match=lines.exec(text)))if(isChapterHeading(match[2]))found.push({offset:match.index+match[1].length,title:match[2].trim()});return found;}
const heading='第12章 纸桥\n';const body='这是一段专为性能测试生成的原创文字，不属于任何实际书籍。'.repeat(10);
const sample=(heading+Array.from({length:11},()=>body+'\n').join('')).repeat(130);
const oneLine='原创长行'.repeat(335000)+'\n'+heading;
for(const [name,s] of [['mixed',sample],['overlong',oneLine]]) {
 let oldMs=0,newMs=0,a,b;
 for(let i=0;i<30;i++){let st=performance.now();a=old(s);oldMs+=performance.now()-st;st=performance.now();b=chapterHeadings(s);newMs+=performance.now()-st;}
 if(JSON.stringify(a)!==JSON.stringify(b)) throw Error('offset mismatch');
 console.log(JSON.stringify({fixture:name,bytes:Buffer.byteLength(s),headings:b.length,runs:30,oldMs:+(oldMs/30).toFixed(3),newMs:+(newMs/30).toFixed(3),speedup:+(oldMs/newMs).toFixed(2)}));
}