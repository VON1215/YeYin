import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {stripTypeScriptTypes} from 'node:module';
import {paragraphSlices} from '../entry/src/main/ets/service/TxtStructure.ts';
const src=fs.readFileSync(new URL('../entry/src/main/ets/model/DuokanMigration.ts',import.meta.url),'utf8').replace(/^import[^;]+;/gm,'').replace(/^export /gm,'');
const {duokanResolveTxt,duokanNormalized,duokanUniqueTxtBookmarkPosition,duokanTxtTextAnchor,duokanOrderedTxtBookmarkPosition,duokanResolveEpub,duokanEpubIndexModes,duokanEpubGlobalMatches}=vm.runInNewContext(stripTypeScriptTypes(src)+'\n({duokanResolveTxt,duokanNormalized,duokanUniqueTxtBookmarkPosition: typeof duokanUniqueTxtBookmarkPosition==="function"?duokanUniqueTxtBookmarkPosition:undefined,duokanTxtTextAnchor:typeof duokanTxtTextAnchor==="function"?duokanTxtTextAnchor:undefined,duokanOrderedTxtBookmarkPosition,duokanResolveEpub,duokanEpubIndexModes,duokanEpubGlobalMatches})',{paragraphSlices,Uint8Array});
const long='This original synthetic bookmark has a sufficiently distinctive and complete passage.';
const bAt=(s,n)=>Buffer.byteLength(s.slice(0,n)),range=(a,b=a)=>[{byte_offset:a},{byte_offset:b}];
const decode=b=>new TextDecoder('utf-8',{fatal:true}).decode(b);
const chapter=s=>({start:0,end:Buffer.byteLength(s),text:s,paras:paragraphSlices(s).map(x=>x.text)});
test('repeated long bookmark succeeds only when original exact byte offset corroborates full sample',()=>{
 const s=long+'\r\nOther original chapter content.\r\n'+long;
 const b=Buffer.from(s),i=s.lastIndexOf(long),c=chapter(s);
 const m=duokanResolveTxt(b,s,c,0,range(bAt(s,i)),long,'BOOKMARK',decode,0,duokanNormalized(s));
 assert.equal(m.anchor?.paragraph,2);
 assert.equal(duokanResolveTxt(b,s,c,0,range(bAt(s,i-3)),long,'BOOKMARK',decode,0,duokanNormalized(s)).anchor,undefined);
 assert.equal(duokanResolveTxt(b,s,c,0,range(bAt(s,i)),'This original','BOOKMARK',decode,0,duokanNormalized(s)).anchor,undefined);
 assert.equal(duokanResolveTxt(b,s,c,0,range(bAt(s,i)),long,'COMMENT',decode,0,duokanNormalized(s)).anchor,undefined);
});
test('unique long normalized sample restores exact source text index after offset disagreement; ambiguity and short samples remain rejected',()=>{
 const s='  \r\nOriginal header with emoji \u{1f642}\r\n  '+long.replace('synthetic ','synthetic\r\n\t')+'\r\n';
 const index=duokanUniqueTxtBookmarkPosition(s,duokanNormalized(s),long);
 assert.equal(index,s.indexOf('This original'));
 const a=duokanTxtTextAnchor(chapter(s),0,index);assert.ok(a.anchor);assert.equal(a.anchor.chapter,0);
 const repeat=s+'\r\n'+long;assert.equal(duokanUniqueTxtBookmarkPosition(repeat,duokanNormalized(repeat),long),-1);
 assert.equal(duokanUniqueTxtBookmarkPosition(s,duokanNormalized(s),'Original header'),-1);
 assert.equal(duokanTxtTextAnchor(chapter(s),0,s.indexOf('\u{1f642}')+1).anchor,undefined);
});
test('EPUB long duplicated sample requires independently agreeing raw and current spine index and unique occurrence inside chapter',()=>{
 const c=[{rawSpineIndex:0,manifestId:'a',path:'a.xhtml',paras:[long]},{rawSpineIndex:1,manifestId:'b',path:'b.xhtml',paras:[long]}];
 assert.equal(duokanResolveEpub(c,[{chapter_id:'',chapter_index:1}],long,undefined,'BOOKMARK').anchor?.chapter,1);
 assert.equal(duokanResolveEpub(c,[{chapter_id:'',chapter_index:1}],long,undefined,'COMMENT').anchor,undefined);
 c[0].rawSpineIndex=1; assert.equal(duokanResolveEpub(c,[{chapter_id:'',chapter_index:1}],long,undefined,'BOOKMARK').anchor,undefined);
});

test('independent source-order witnesses disambiguate repeated text; nonmonotonic or multiple in-range candidates are rejected',()=>{
 const s=long+'\r\nIndependent anchor one.\r\n'+long+'\r\nIndependent anchor two.\r\n'+long;
 const a=s.indexOf('Independent anchor one'),b=s.indexOf('Independent anchor two'),middle=s.indexOf(long,a);
 const w=[{source:120,position:a},{source:240,position:b}];
 assert.equal(duokanOrderedTxtBookmarkPosition(s,duokanNormalized(s),long,160,w),middle);
 assert.equal(duokanOrderedTxtBookmarkPosition(s,duokanNormalized(s),long,80,w),0);
 assert.equal(duokanOrderedTxtBookmarkPosition(s,duokanNormalized(s),long,250,w),s.lastIndexOf(long));
 assert.equal(duokanOrderedTxtBookmarkPosition(s,duokanNormalized(s),long,160,[{source:120,position:b},{source:240,position:a}]),-1);
 assert.equal(duokanOrderedTxtBookmarkPosition(s,duokanNormalized(s),long,160,[{source:120,position:0},{source:240,position:s.length-1}]),-1);
 assert.equal(duokanOrderedTxtBookmarkPosition(s,duokanNormalized(s),long,160,[w[0]]),-1);
});
test('positive TXT bookmark span with normalized full prefix disambiguates repeated long text without weakening comment spans',()=>{
 const passage=long.replace('synthetic ','synthetic\r\n  ')+' More words.';
 const s=passage+'\r\nUnrelated.\r\n'+passage,idx=s.lastIndexOf(passage),bytes=Buffer.from(s);
 const left=bAt(s,idx),right=left+Buffer.byteLength(passage),match=duokanResolveTxt(bytes,s,chapter(s),0,range(left,right),long,'BOOKMARK',decode,0,duokanNormalized(s));
 assert.ok(match.anchor);assert.equal(duokanResolveTxt(bytes,s,chapter(s),0,range(left,right),long,'COMMENT',decode,0,duokanNormalized(s)).anchor,undefined);
});
test('three independent unique EPUB chapter witnesses disambiguate the raw spine convention; contrary evidence and different revision remain strict',()=>{
 const texts=['Independent synthetic evidence passage number one with enough words and characters.','Independent synthetic evidence passage number two with enough words and characters.','Independent synthetic evidence passage number three with enough words and characters.',long,long];
 const c=texts.map((x,i)=>({rawSpineIndex:i+2,manifestId:'m'+i,path:'c'+i+'.xhtml',paras:[x]}));
 const mk=(i,sample,revision='r')=>({type:'BOOKMARK',range:JSON.stringify([{chapter_id:'',chapter_index:i,kernel_version:'k',book_revision:revision}]),sample});
 const rows=[mk(2,texts[0]),mk(3,texts[1]),mk(4,texts[2]),mk(5,long),mk(5,long,'other')];
 const global=duokanEpubGlobalMatches(c,rows,()=>true),modes=duokanEpubIndexModes(c,rows,global);
 const call=(row,ms)=>duokanResolveEpub(c,JSON.parse(row.range),row.sample,global,'BOOKMARK',ms);
 assert.equal(call(rows[3],modes).anchor?.chapter,3);
 assert.equal(call(rows[4],modes).anchor,undefined);
 const contrary=[...rows,mk(1,texts[1])];const conflicts=duokanEpubIndexModes(c,contrary,duokanEpubGlobalMatches(c,contrary,()=>true));
 assert.equal(call(rows[3],conflicts).anchor,undefined);
});