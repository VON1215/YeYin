import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {flattenEpubTocCandidate,parseNcxNodes,parseNavNodes,visibleEpubToc,tocEntryContainsChapter,EPUB_TOC_VERSION,EPUB_TOC_LAYOUT_VERSION} from '../entry/src/main/ets/model/EpubToc.ts';
const paths=['v1','a','b','split1','split2','v2','c','d','appendix'].map(x=>x+'.xhtml');
const title='\u7b2c031\u56de \u539f\u521b\u6807\u9898';
const titles=['Volume A','\u7b2c030\u56de One',title,title,title,'Volume B','\u7b2c001\u56de Two','\u7b2c002\u56de Three','Appendix'];
const item=(name,path,children='')=>'<navPoint><navLabel><text>'+name+'</text></navLabel><content src="'+path+'"/>'+children+'</navPoint>';
const ncx='<navMap>'+item('Volume A',paths[0],item(titles[1],paths[1])+item(title,paths[2]))+item('Volume B',paths[5],item(titles[6],paths[6])+item(titles[7],paths[7]))+'</navMap>';
const nav='<nav epub:type="toc"><ol><li><a href="'+paths[0]+'">Volume A</a><ol><li><a href="'+paths[1]+'">'+titles[1]+'</a></li><li><a href="'+paths[2]+'">'+title+'</a></li></ol></li><li><a href="'+paths[5]+'">Volume B</a><ol><li><a href="'+paths[6]+'">'+titles[6]+'</a></li><li><a href="'+paths[7]+'">'+titles[7]+'</a></li></ol></li></ol></nav>';
const only=[false,false,false,true,true,false,false,false,true];
function build(nodes,flags=only,extraPaths=paths,labels=titles){return flattenEpubTocCandidate(nodes,x=>x.split('#')[0],extraPaths,labels,undefined,flags);}
for(const [name,nodes] of [['NCX',parseNcxNodes(ncx)],['NAV',parseNavNodes(nav)]])test(name+' omitted contiguous metadata-only chapter continuation at volume end preserves authors hierarchy and stable IDs',()=>{
 const old=build(nodes,[]),next=build(nodes);
 assert.deepEqual(old.map(x=>x.chapter),[0,1,2,3,4,5,6,7,8]);
 assert.deepEqual(next.map(x=>x.chapter),[0,1,2,5,6,7,8]);
 const logical=next.find(x=>x.chapter===2);assert.equal(logical.endChapter,4);assert.equal(logical.depth,1);
 for(const i of [2,3,4])assert(tocEntryContainsChapter(logical,i));assert(!tocEntryContainsChapter(logical,5));
 assert.deepEqual(next.map(x=>x.id),old.filter(x=>x.chapter!==3&&x.chapter!==4).map(x=>x.id));
 assert.deepEqual(next.filter(x=>x.group).map(x=>[x.id,x.childCount]),old.filter(x=>x.group).map(x=>[x.id,x.childCount]));
 assert.deepEqual(visibleEpubToc(next,[next[0].id]).map(x=>x.chapter),[0,5,6,7,8]);
});
test('individual explicit same-label target, heading-bearing missing target, arbitrary similar labels and duplicate paths stay navigable',()=>{
 const nodes=parseNcxNodes(ncx);nodes[0].children.push({title,href:paths[3],children:[]});
 let result=build(nodes);assert(result.some(x=>x.chapter===3));assert(result.some(x=>x.chapter===3&&x.endChapter===4));
 result=build(parseNcxNodes(ncx),[false,false,false,false,true,false,false,false,true]);
 assert(result.some(x=>x.chapter===3));assert(result.some(x=>x.chapter===4));
 const different=titles.slice();different[3]=title+' II';result=build(parseNcxNodes(ncx),only,paths,different);
 assert(result.some(x=>x.chapter===3));assert(result.some(x=>x.chapter===4));
 const duplicate=paths.slice();duplicate[3]=paths[2];result=build(parseNcxNodes(ncx),only,duplicate);
 assert(result.some(x=>x.chapter===3));assert(result.some(x=>x.chapter===4));
});
test('multiple explicit fragment targets never swallowed or claimed as an ambiguous preceding leaf',()=>{
 const n=parseNcxNodes(ncx);n[0].children.push({title,href:paths[2]+'#distinct',children:[]});
 const result=flattenEpubTocCandidate(n,x=>x.split('#')[0],paths,titles,()=>({paragraph:2,character:1}),only);
 assert.equal(result.filter(x=>x.chapter===2).length,2);assert(result.some(x=>x.chapter===2&&x.paragraph===2&&x.character===1));
 assert(result.some(x=>x.chapter===3));assert(result.some(x=>x.chapter===4));
});
test('version checks force existing EPUB layout rebuild while retaining original parser and portable fold epoch',()=>{
 const read=p=>readFileSync(new URL('../entry/src/main/ets/'+p,import.meta.url),'utf8');
 const parsing=read('service/BookParsing.ets'),library=read('service/Library.ets'),reader=read('pages/Reader.ets');
 assert.equal(EPUB_TOC_VERSION,6);assert.equal(EPUB_TOC_LAYOUT_VERSION,1);
 assert.match(parsing,/titleOnly.push\(!authoredHeading && !!heading\)/);
 assert.equal((parsing.match(/chapterPaths, chapterTitles, resolveTocAnchor, titleOnly\)/g)||[]).length,2);
 assert.match(parsing,/book.tocLayoutVersion = EPUB_TOC_LAYOUT_VERSION/);
 assert.match(library,/book.format !== 'epub' \|\| book.tocLayoutVersion === EPUB_TOC_LAYOUT_VERSION/);
 assert.match(library,/book.tocLayoutVersion !== EPUB_TOC_LAYOUT_VERSION/);
 assert.match(library,/await Library.writeRebuilt\(rebuilt, book, false\)/);
 assert.match(reader,/tocEntryContainsChapter\(this.tocVisible\[index\], this.book.chapter\)/);
 assert.match(reader,/tocEntryContainsChapter\(entry, this.book.chapter\)/);
 assert.match(reader,/this.navigateChapter\(entry.chapter, entry.paragraph, entry.character\)/);
});

test('named bonus continuations preserve explicitly authored bonus chapter and hierarchy without inventing a second logical row',()=>{
 const bonus='\u539f\u521b\u756a\u5916\uff08\u6545\u4e8b\uff09';
 const n=parseNcxNodes(ncx);n[0].children[1].title=bonus;
 const labels=titles.slice();labels[2]=bonus;labels[3]=bonus;labels[4]='\u756a\u5916\uff1a\u65b0\u4f5c';
 const result=build(n,only,paths,labels);
 assert.equal(result.find(x=>x.chapter===2).endChapter,3);
 assert(!result.some(x=>x.chapter===3));assert(result.some(x=>x.chapter===4));
 // A real explicit separate bonus with identical label is still independent.
 n[0].children.push({title:bonus,href:paths[3],children:[]});
 const explicit=build(n,only,paths,labels);
 assert(explicit.some(x=>x.chapter===2));assert(explicit.some(x=>x.chapter===3));
});