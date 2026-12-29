import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {stripTypeScriptTypes} from 'node:module';
import {decodeNcxText} from '../entry/src/main/ets/model/EpubToc.ts';
import * as metadata from '../entry/src/main/ets/service/TxtMetadata.ts';
import {htmlText} from '../entry/src/main/ets/service/EpubText.ts';
test('explicit TXT bilingual pen names preserve both members, never append editorial notes or prose',()=>{
 for(const [s,expected] of [
   ['作者：shzhwsy（蒹葭蒼蒼）','shzhwsy（蒹葭蒼蒼）'],
   ['作者：inkfox (水木)','inkfox(水木)'],
   ['Author: Jane Austen (Jane)','Jane Austen(Jane)'],
   ['作者：張三（笔者正在讲述一个故事）',''],
   ['作者：张三（编辑）',''],
   ['作者：张三（https://example.com）',''],
   ['shzhwsy（蒹葭蒼蒼）','']
 ]) assert.equal(metadata.extractTxtAuthor(s),expected,s);
 assert.equal(metadata.TXT_AUTHOR_VERSION,5);
});
const packageWith=metadata=>'<package xmlns:dc="http://purl.org/dc/elements/1.1/"><metadata>'+metadata+'</metadata><manifest/><spine/></package>';
test('EPUB author cleans clearly contaminated long prose tail, preserves normal names, multiple creators and explicit role',()=>{
 const extract=source=>metadata.extractEpubAuthor(packageWith(source),htmlText);
 assert.equal(extract('<dc:creator>aijing,这里是一句专为测试编造的漫长简介，描述了许多完全不属于作者姓名的内容。</dc:creator>'),'aijing');
 assert.equal(extract('<dc:creator>Doe, Jane</dc:creator>'),'Doe, Jane');
 assert.equal(extract('<dc:creator>张三，李四</dc:creator>'),'张三，李四');
 assert.equal(extract('<dc:creator>Александр Пушкин</dc:creator>'),'Александр Пушкин');
 assert.equal(extract('<dc:creator id="a">Jane &amp; Mary</dc:creator><dc:creator id="ed">Editor Name</dc:creator><meta name="cover" content="cover"/><meta refines="#a" property="role" scheme="marc:relators">aut</meta><meta refines="#ed" property="role">edt</meta>'),'Jane & Mary');
 assert.equal(extract('<dc:creator opf:role="trl">Translator</dc:creator><dc:creator opf:role="aut">Author One</dc:creator><dc:creator>Author Two</dc:creator>'),'Author One、Author Two');
 assert.equal(extract('<!-- <dc:creator>Fake</dc:creator> --><dc:creator><![CDATA[Small & Kind]]></dc:creator><dc:contributor>Not author</dc:contributor>'),'Small & Kind');
 assert.equal(extract('<dc:creator>张三</dc:creator><dc:creator>张三</dc:creator>'),'张三');
 assert.equal(extract('<dc:creator opf:role="trl">Translator</dc:creator>'),'');
 assert.equal(metadata.extractEpubAuthor('<package><manifest><dc:creator>Not metadata</dc:creator></manifest></package>',htmlText),'');
 assert.equal(metadata.epubAuthorNeedsScan('epub',0),true);
 assert.equal(metadata.epubAuthorNeedsScan('epub',metadata.EPUB_AUTHOR_VERSION),false);
 assert.equal(metadata.epubAuthorNeedsScan('txt',0),false);
});
test('EPUB author version updated without loading chapters or reindexing, cache path & ready marker guarded',()=>{
 const parsing=readFileSync(new URL('../entry/src/main/ets/service/BookParsing.ets',import.meta.url),'utf8');
 const tasks=readFileSync(new URL('../entry/src/main/ets/service/BookTasks.ets',import.meta.url),'utf8');
 const source=parsing.match(/export function scanCachedEpubAuthor\([^\n]+\{([\s\S]+?)\n\}/)?.[1];
 assert.ok(source);
 assert.match(source,/cache !== cacheRoot \+ '\/' \+ id/);
 assert.match(source,/\.ready/);
 assert.match(source,/extractEpubAuthor\(readEpubPackage\(cache\), htmlText\)/);
 assert.doesNotMatch(source,/scanEpub\(|decompressFile|loadChapter\(|remapBookAnchors/);
 assert.match(parsing,/book\.authorVersion = EPUB_AUTHOR_VERSION/);
 assert.match(tasks,/static async epubAuthor\(book: Book, cacheRoot: string\)/);
});
test('actual cache-only EPUB migration reads just the ready container and safe OPF; rejects mismatched/unready/traversal',()=>{
 const src=readFileSync(new URL('../entry/src/main/ets/service/BookParsing.ets',import.meta.url),'utf8');
 const functions=src.slice(src.indexOf('function attr('),src.indexOf('// Validate the central directory'))+
   src.slice(src.indexOf('function epubPackagePath('),src.indexOf('async function scanEpub(')).replace(/^export function /gm,'function ');
 const root='/private/epub',id='a'.repeat(64),cache=root+'/'+id,reads=[];
 let ready=true,container='<container><rootfiles><rootfile full-path="OPS/package.opf"/></rootfiles></container>';
 const ctx={fs:{accessSync:path=>{assert.equal(path,cache+'/.ready');return ready}},readText:(path)=>{
  reads.push(path);
  if(path===cache+'/META-INF/container.xml')return container;
  assert.equal(path,cache+'/OPS/package.opf');return packageWith('<dc:creator>inkfox</dc:creator>');
 },decodeNcxText,extractEpubAuthor:metadata.extractEpubAuthor,htmlText};
 vm.createContext(ctx);vm.runInContext(stripTypeScriptTypes(functions)+';globalThis.scan=scanCachedEpubAuthor;',ctx);
 assert.equal(ctx.scan(id,cache,root),'inkfox');
 assert.deepEqual(reads,[cache+'/META-INF/container.xml',cache+'/OPS/package.opf']);
 assert.throws(()=>ctx.scan(id,'/other/'+id,root));
 ready=false;assert.throws(()=>ctx.scan(id,cache,root));assert.equal(reads.length,2);
 ready=true;container='<container><rootfile full-path="../outside.opf"/></container>';
 assert.throws(()=>ctx.scan(id,cache,root));assert.equal(reads.length,3);
});