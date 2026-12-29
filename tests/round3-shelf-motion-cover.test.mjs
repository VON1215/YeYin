import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as sorts from '../entry/src/main/ets/service/ShelfSort.ts';
import * as motion from '../entry/src/main/ets/service/ShelfFolderMotion.ts';
import * as covers from '../entry/src/main/ets/model/TxtCovers.ts';
const index = readFileSync(new URL('../entry/src/main/ets/pages/Index.ets',import.meta.url),'utf8');
const cover = readFileSync(new URL('../entry/src/main/ets/components/TxtCover.ets',import.meta.url),'utf8');
test('R3-22 virtual and real folders have independent persisted sort scopes and an actual folder control',()=>{
 assert.equal(typeof sorts.shelfSortScope,'function');
 assert.equal(sorts.shelfSortScope('',''),'');
 assert.equal(sorts.shelfSortScope('file://folder',''),'file://folder');
 assert.notEqual(sorts.shelfSortScope('','group-demo'),sorts.shelfSortScope('','group-other'));
 assert.match(index,/id\('folderSort'\)/);
 assert.match(index,/const root = this\.sortScope\(\);[^\n]*const choice/);
});
test('R3-3 folder motion uses populated snapshots and isolated overlay geometry instead of transforming the shelf',()=>{
 assert.equal(typeof motion.shelfFolderOverlayPlan,'function');
 const plan=motion.shelfFolderOverlayPlan({x:30,y:160,width:80,height:116},{x:0,y:0,width:360,height:720});
 assert.ok(plan.durationMs<=220);
 assert.equal(plan.useSource,true);
 assert.deepEqual(plan.source,{x:30,y:160,width:80,height:116});
 assert.deepEqual(plan.target,{x:0,y:72,width:360,height:648});
 assert.equal(motion.shelfCacheFolder(64,1600),true);
 assert.equal(motion.shelfCacheFolder(65,1600),false);
 assert.equal(motion.shelfCacheFolder(1,1601),false);
 assert.match(index,/private rootSnapshot: ShelfSnapshot/);
 assert.match(index,/snapshot\.folderEntries\.set\(/);
 assert.match(index,/const cached = this\.rootSnapshot/);
 assert.match(index,/shelfFolderOverlayPlan\(/);
 assert.match(index,/private async runShelfSwap[\s\S]+?animateFolderFrame\(plan,/);
 assert.doesNotMatch(index,/this\.shelfMotionScale\s*=/);
});
test('R3-5 and 11 retain edge-directed reveals with dedicated latest search and management springs',()=>{
 assert.equal(motion.SHELF_REVEAL_MS,120);
 assert.match(index,/private changeSearch\(open: boolean\)/);
 assert.match(index,/\.transition\(shelfRevealTransition\(-1\)\)/);
 assert.match(index,/id\('shelfBatchBar'\)[^\n]*\.transition\(shelfManageTransition\(1\)\)/);
 assert.match(index,/id\('folderSelectionBar'\)[^\n]*\.transition\(shelfManageTransition\(1\)\)/);
});
test('R3-17 revised TXT covers use one original blue paper style rather than hashed colours',()=>{
 assert.equal(typeof covers.txtCoverStyle,'function');
 const style=covers.txtCoverStyle();
 assert.equal(style.asset,'book_txt_blue_paper_v2.png');
 assert.equal(style.ink,'#FFFFFF');
 assert.match(style.background,/^#[0-9A-F]{6}$/);
 assert.equal((cover.match(/Image\(\$r\('app\.media\.book_txt_blue_paper_v2'\)\)/g)||[]).length,1);
 assert.doesNotMatch(cover,/book_txt_moss_v1|book_txt_oat_v1|book_txt_mist_v1|txtCoverTone\(/);
});
test('R3-17 revised titles have fixed upper-quarter positioning and max two lines rather than auto sizing',()=>{
 const full=covers.txtCoverTitleLayout(false), mini=covers.txtCoverTitleLayout(true);
 assert.equal(full.top,26); assert.equal(mini.top,26);
 assert.equal(full.left,mini.left); assert.equal(full.right,mini.right);
 assert.equal(full.maxLines,2); assert.equal(mini.maxLines,2);
 assert.ok(full.fontSize>mini.fontSize);
 assert.equal('minFontSize' in full,false);
 assert.match(cover,/\.position\(\{ x: this\.layout\(\)\.left \+ '%', y: this\.layout\(\)\.top \+ '%' \}\)/);
 assert.match(cover,/\.textAlign\(TextAlign\.Center\)/);
 assert.match(cover,/\.maxLines\(this\.layout\(\)\.maxLines\)/);
 assert.match(cover,/\.textOverflow\(\{ overflow: TextOverflow\.Ellipsis \}\)/);
 assert.doesNotMatch(cover,/\.minFontSize\(|\.maxFontSize\(|HeightAdaptivePolicy/);
});
test('R3-17 revised covers retain original art priority and a small decorative TXT mark',()=>{
 assert.match(cover,/Text\('TXT'\)/);
 assert.match(cover,/\.fontFamily\('serif'\)/);
 assert.match(cover,/id\('txtCoverMark_' \+ this\.bookId\)/);
 assert.match(cover,/\.hitTestBehavior\(HitTestMode\.None\)/);
 assert.ok(index.indexOf("else if (book.cover)")<index.lastIndexOf("else if (isDefaultTxtCover"));
 assert.equal(covers.isDefaultTxtCover('txt','custom.png',''),false);
 assert.equal(covers.isDefaultTxtCover('epub','',''),false);
 assert.equal(covers.isDefaultTxtCover('txt','','group:fixture'),false);
});

test('R3 TXT blue-paper title uses a smaller regular-weight pure white label and proportionate mini marker',()=>{
 const full=covers.txtCoverTitleLayout(false),mini=covers.txtCoverTitleLayout(true),style=covers.txtCoverStyle();
 assert.equal(full.fontSize,10);assert.equal(full.lineHeight,13);assert.equal(mini.fontSize,5.5);assert.equal(mini.lineHeight,7);
 assert.equal(full.markerFontSize,7);assert.equal(mini.markerFontSize,4.5);
 assert.equal(full.top,26);assert.equal(full.maxLines,2);assert.equal(mini.top,26);assert.equal(mini.maxLines,2);
 assert.equal(style.ink,'#FFFFFF');assert.equal(style.background,'#477DAD');
 const title=cover.slice(cover.indexOf('Text(this.title)'),cover.indexOf("Row({ space: this.layout().markerGap })"));
 assert.match(title,/fontWeight\(FontWeight\.Normal\)/);assert.match(title,/fontColor\(this\.style\(\)\.ink\)/);
 assert.match(cover,/backgroundColor\(this\.style\(\)\.background\)/);
 assert.doesNotMatch(title,/fontWeight\(FontWeight\.(?:Medium|Bold|Black)\)/);
});
