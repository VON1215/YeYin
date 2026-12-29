import vm from 'node:vm';
import fs from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { fileURLToPath } from 'node:url';
import { paragraphSlices as currentParagraphSlices } from '../entry/src/main/ets/service/TxtStructure.ts';
import { normalizeSample, resolveTxtAnchor } from './duokan-txt-anchor.mjs';
const ROOT = fileURLToPath(new URL('../', import.meta.url));
const REVS = Object.freeze([
  'e8a9bd29cb9b1b36a47f498346d53ff67f114004',
  'dc0432ee739b087b8148432934f1909e6452bd5e',
  '6554bdcaa58ac03417733ef41d3558c656b23c71',
  '9034e2b9439fe7a6410dee12ea6e7b9eef5c14bf',
  'a836407f56a52d408d0b8384e9ea40acb39995f7',
  'd45a2abe854031097e7edc91d4b1d4707e6f7828'
]);
const fetchSource=(rev,name)=>fs.readFileSync(new URL('./history-parser-v4/'+rev+'/entry/src/main/ets/'+name, import.meta.url),'utf8');
const unexport=source=>source.replace(/^export\s+/gm,'');
const decoder=(bytes,encoding='utf-8',fatal=false)=>new TextDecoder(encoding,{fatal}).decode(bytes);
let programs;
function historicalPrograms(){
 if(programs) return programs;
 programs=REVS.map((rev,i)=>{
  const model=fetchSource(rev,'model/Books.ets');
  if(!/export const PARSER_VERSION:\s*number\s*=\s*4\s*;/.test(model)) throw new Error('Unexpected historical parser version');
  const source=fetchSource(rev,'service/BookParsing.ets');
  let start=source.indexOf('class TxtHeadInfo');
  if(start<0) start=source.indexOf('function scanTxt(');
  let end=source.indexOf('function epubPackagePath(');
  if(end<0) end=source.indexOf('async function scanEpub(');
  if(start<0||end<=start) throw new Error('Unsupported historical scanner source');
  const slices=fetchSource(rev,'service/TxtStructure.ts');
  const metadata=fetchSource(rev,'service/TxtMetadata.ts');
  const titles=i>=4?fetchSource(rev,'model/BookFilenameTitle.ts'):'';
  const code=[slices,metadata,titles,source.slice(start,end)].map(unexport).join('\n');
  return {rev,script:new vm.Script(stripTypeScriptTypes(code)+'\nscanTxt(book,0,size);\nthis.slices=paragraphSlices;')};
 });
 return programs;
}
function samePoints(a,b){
 return a.length===b.length && a.every((x,i)=>x.offset===b[i].offset&&x.text===b[i].text);
}
function sameBook(a,b){
 return a.encoding===b.encoding && a.bom===b.bom && a.chapters.length===b.chapters.length && (a.chapters===b.chapters || a.chapters.every((x,i)=>{
  const y=b.chapters[i];return x.start===y.start&&x.end===y.end&&x.title===y.title&&samePoints(x.points,y.points);
 }));
}
function runVariant(bytes,bom,program){
 const book={encoding:'',author:'',title:'',chapters:[]};
 class Chapter {}
 const context=vm.createContext({book,Chapter,decode:decoder,readBytes:(_fd,at,len)=>bytes.subarray(at,at+len),size:bytes.length});
 program.script.runInContext(context,{timeout:30000});
 const text=decoder(bytes.subarray(bom),book.encoding,true);
 if(text.includes('\ufffd')) throw new Error('Ambiguous decoded source');
 const chapters=Array.from(book.chapters,ch=>{
  const text=decoder(bytes.subarray(ch.start,ch.end),book.encoding,true);
  const points=Array.from(context.slices(text),p=>({offset:p.offset,text:p.text}));
  if(!samePoints(points,currentParagraphSlices(text))) throw new Error('Historical paragraphs differ from current runtime');
  return {start:ch.start,end:ch.end,title:ch.title,text,points,paras:points.map(p=>p.text)};
 });
 return {bytes,bom,encoding:book.encoding,text,normalized:normalizeSample(text),chapters,parserVersion:4};
}
/** Fail closed for differing whole-book layouts or unknown parser evidence. No checkout, edits, or index writes. */
export function analyzeTxtV4(input){
 const bytes=Buffer.from(input);
 if(!bytes.length||bytes.length>67108864) return {reason:'unsupported-source-size'};
 try{
  const bom=bytes[0]===0xef&&bytes[1]===0xbb&&bytes[2]===0xbf?3:0;
  let uniform;
  const variants=[];
  for(const program of historicalPrograms()){
   const analysis=runVariant(bytes,bom,program);
   if(uniform&&!sameBook(uniform,analysis)) return {reason:'historical-v4-layout-ambiguous'};
   uniform??=analysis;
   variants.push({rev:program.rev,...uniform});
  }
  return {...uniform,variants};
 }catch{return {reason:'historical-v4-analysis-failed'};}
}
export function resolveTxtV4Anchor(analysis,range,sample,type='BOOKMARK',options={}){
 if(analysis?.reason) return {reason:analysis.reason};
 if(analysis?.parserVersion!==4||analysis.variants?.length!==REVS.length||
    !analysis.variants.every((variant,i)=>variant.rev===REVS[i]&&sameBook(analysis,variant)))return {reason:'historical-v4-analysis-invalid'};
 let first;
 for(const variant of analysis.variants){
  const result=variant.chapters===analysis.chapters&&variant.bytes===analysis.bytes&&first?first:resolveTxtAnchor(variant,range,sample,type,options);
  if(first&&JSON.stringify(first)!==JSON.stringify(result))return {reason:'historical-v4-anchor-ambiguous'};
  first??=result;
 }
 return first;
}


