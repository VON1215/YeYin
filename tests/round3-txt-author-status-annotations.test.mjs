import {test} from 'node:test';
import assert from 'node:assert/strict';
import {extractTxtAuthor,TXT_AUTHOR_VERSION,txtAuthorNeedsScan} from '../entry/src/main/ets/service/TxtMetadata.ts';
test('explicit byline strips only known trailing volume / publication status square tags',()=>{
 for(const [text,want] of [
  ['作者：疗贫[上、中、后][已完结]','疗贫'],
  ['作品作者：疗贫［上中后］【已完結】','疗贫'],
  ['作者：疗贫[上中下][连载中]','疗贫'],
  ['作者：疗贫[上册、中册、后册][完结、全本]','疗贫'],
  ['作者：疗贫［上中下／已完結］[連載中；更新中]','疗贫'],
  ['作者：疗贫[上册][全本]','疗贫'],
  ['作者：疗贫〔後篇〕[連載]','疗贫'],
  ['作者：疗贫[第一卷][未完结]','疗贫'],
  ['作者：疗贫[上、下][完本]','疗贫'],
  ['作者：疗贫[中部][更新中]','疗贫'],
  ['作者：疗贫［上／中／下］【已完結】','疗贫'],
  ['作者：\n疗贫[上、中、后][已完结]','疗贫'],
  ['作者：【疗贫[上中后][已完结]】','疗贫'],
  ['作者：[疗贫][完结]','疗贫'],
  ['作者：疗贫[已完结] 著','疗贫'],
  ['作者：療貧[已完結]','療貧']
 ]) assert.equal(extractTxtAuthor(text),want,text);
 assert.equal(TXT_AUTHOR_VERSION,5);
 assert.equal(txtAuthorNeedsScan('txt',3),true);
 assert.equal(txtAuthorNeedsScan('txt',4),true);
 assert.equal(txtAuthorNeedsScan('txt',5),false);
 assert.equal(txtAuthorNeedsScan('epub',0),false);
});
test('real parenthetical/bilingual and distinct bracket pseudonyms are preserved; uncertain or prose tags cannot become a guessed author',()=>{
 for(const [text,want] of [
  ['作者：shzhwsy（蒹葭蒼蒼）[已完结]','shzhwsy（蒹葭蒼蒼）'],
  ['作者：疗贫（长河）[上中下]','疗贫（长河）'],
  ['作者：疗贫[长河]','疗贫[长河]'],
  ['作者：疗贫［长河］[完结]','疗贫［长河］'],
  ['作者：疗贫[长河][完结]','疗贫[长河]'],
  ['作者：疗贫[上班族]','疗贫[上班族]'],
  ['作者：疗贫[上册,不明提示]',''],
  ['作者：疗贫[这是不应当被当作作者姓名的一段很长的提示]',''],
  ['作者：疗贫[已完结小说]',''],
  ['作者：[已完结]',''],
  ['作者：疗贫[编辑]',''],
  ['疗贫[上、中、后][已完结]',''],
  ['疗贫[已完结] 著',''],
  ['作者说：疗贫[已完结]',''],
  ['作者：疗贫[不完整','']
 ]) assert.equal(extractTxtAuthor(text),want,text);
});