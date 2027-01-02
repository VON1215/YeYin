import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {stripTypeScriptTypes} from 'node:module';
const src=fs.readFileSync(new URL('../entry/src/main/ets/components/ListeningPanel.ets',import.meta.url),'utf8');
function method(name){let a=src.indexOf('  private '+name+'(');if(a<0)a=src.indexOf('  private async '+name+'(');assert.ok(a>=0,name);const r=/\n  (?:private |@Builder |build\()/g;r.lastIndex=a+4;return src.slice(a,r.exec(src).index).replace(/^  private /,'  ');}
const plain=v=>JSON.parse(JSON.stringify(v));
function setup({choice=1,fail=false}={}){
 const roles=[{name:'旁白',voice:'n',speed:1},{name:'甲',voice:'a',speed:1.2,traits:['冷静']},{name:'乙',voice:'b',speed:1.3,traits:['沉稳']}],cast={roles};const events=[];
 const ctx={appUiText:v=>v,nativeDialogBackground:()=>undefined,nativeDialogBlur:()=>undefined,$r:v=>v,listeningRoleRows:(roles,voices,order)=>({roles,order}),Speech:{async removeRole(book,name){events.push(['remove',book.id,name]);if(fail)throw Error('save failed');return {roles:roles.filter(r=>r.name!==name)}}},Library:{async setSetting(key,raw){events.push(['order',key,JSON.parse(raw)])}}};
 vm.runInNewContext(stripTypeScriptTypes('class P{'+['roleIndexByIdentity','canRemoveRole','deleteRole','loadDraft'].map(method).join('\n')+'};globalThis.P=P;'),ctx);
 const p=Object.assign(new ctx.P(),{book:{id:'fixture'},cast,ready:true,view:'list',voices:[],roleOrder:['乙','甲','旁白'],roleScroller:{closeAllSwipeActions(){events.push(['closeSwipe'])}},roleSource:{replace(rows){events.push(['rows',rows])}},stopPreviewIfNeeded(){events.push(['previewStop'])},captureRoleListPosition(){events.push(['capture'])},restoreRoleListPosition(){events.push(['restore'])},refreshVoiceSources(){},getUIContext:()=>({getPromptAction:()=>({async showDialog(data){events.push(['confirm',data.title]);return {index:choice}},showToast(data){events.push(['toast',data.message])}})})});return {p,roles,events};
}
test('traits are collapsed by default and fresh character editor resets expansion, preserving choices',()=>{
 assert.match(src,/@State roleTraitsExpanded: boolean = false;/);assert.match(src,/id\('listeningRoleTraitsToggle'\)[\s\S]*?\.onClick\(\(\) => this.roleTraitsExpanded = !this.roleTraitsExpanded\)[\s\S]*?if \(this.roleTraitsExpanded\) \{[\s\S]*?id\('listeningRoleTrait_' \+ trait\)/);
 const {p}=setup();p.roleTraitsExpanded=true;p.loadDraft(1);assert.equal(p.roleTraitsExpanded,false);assert.deepEqual(plain(p.roleTraits),['冷静']);p.roleTraitsExpanded=true;p.loadDraft(2);assert.equal(p.roleTraitsExpanded,false);assert.deepEqual(plain(p.roleTraits),['沉稳']);
});
test('native swipeAction end reveals the right-side delete button on left swipe, only on an ordinary role ListItem, with measured card height, native spring bounce and no auto-delete',()=>{
 assert.match(src,/roleScroller: ListScroller = new ListScroller\(\)/);
 const list=src.slice(src.indexOf('@Builder listView()'),src.indexOf('@Builder roleSortView()'));
 assert.match(list,/if \(row\.kind === 'role' && row\.value && row\.value\.name !== '旁白'\) \{[\s\S]*?ListItem\(\) \{[\s\S]*?this\.roleRow\(row\.value, row\.index\)[\s\S]*?\.swipeAction\(\{ end: \(\) => \{ this\.roleDeleteAction\(row\.value\?\.name \|\| ''\); \}, edgeEffect: SwipeEdgeEffect\.Spring, onOffsetChange: \(offset: number\) => this\.trackRoleSwipe\(row\.value\?\.name \|\| '', offset\) \}\)\s*\} else \{/);
 assert.equal((list.match(/\.swipeAction\(/g)||[]).length,1);
 assert.doesNotMatch(list,/\.swipeAction\(\{\s*start:|end:\s*row\.kind|builder:\s*\(\) =>/);
 const action=src.slice(src.indexOf('@Builder roleDeleteAction('),src.indexOf('private roleDemographicsText('));
 assert.match(action,/Button\(\{ type: ButtonType\.Circle \}\) \{[\s\S]*?AppIcon\(\{ name: 'trash-2', iconSize: 20, themeKey: this\.themeKey \}\)[\s\S]*?\.width\(44\)\.height\(44\)[\s\S]*?backgroundColor\(this\.tv\(\)\.dark \? this\.tv\(\)\.surfaceAlt : this\.tv\(\)\.surface\)/);assert.doesNotMatch(action,/Button\('删除'\)|Text\('删除'\)|dangerSoft|dangerText/);assert.match(action,/width\(this.themeKey === APP_UI_THEME_KEY \? 72 : 64\)\.height\(this\.roleSwipeHeight\(name\)\)\.clip\(true\)/);assert.match(src,/\.onAreaChange\(\(_:\s*Area, area:\s*Area\) => this\.captureRoleSwipeHeight\(role\.name, Number\(area\.height\)\)\)/);
 assert.doesNotMatch(src,/onAction:\s*.*deleteRole/);
 assert.match(src,/id\('listeningDeleteRole_' \+ name\)[\s\S]*?\.onClick\(\(\) => this.deleteRole\(name\)\)/);
});
test('narrator, nonexistent, busy roles and canceled dialog never delete',async()=>{
 const h=setup({choice:0});await h.p.deleteRole('旁白');await h.p.deleteRole('unknown');assert.deepEqual(h.events,[]);h.p.analyzing=true;await h.p.deleteRole('甲');assert.deepEqual(h.events,[]);h.p.analyzing=false;await h.p.deleteRole('甲');assert.deepEqual(plain(h.events),[['closeSwipe'],['confirm','删除「甲」？']]);assert.equal(h.p.savingRole,false);assert.equal(h.p.cast.roles.length,3);
});
test('delete exact role after confirmation, preserve other role voices, speeds, order and list position',async()=>{
 const h=setup();await h.p.deleteRole('甲');assert.deepEqual(plain(h.events.slice(0,6)),[['closeSwipe'],['confirm','删除「甲」？'],['previewStop'],['capture'],['remove','fixture','甲'],['order','roleDisplayOrder:fixture',['乙','旁白']]]);assert.equal(h.p.cast.roles.length,2);assert.equal(h.p.cast.roles[1].voice,'b');assert.equal(h.p.cast.roles[1].speed,1.3);assert.deepEqual(plain(h.events.at(-1)),['restore']);assert.equal(h.p.savingRole,false);
});
test('failed removal leaves visible cast and order unchanged',async()=>{
 const h=setup({fail:true});await h.p.deleteRole('乙');assert.equal(h.p.cast.roles.length,3);assert.deepEqual(plain(h.p.roleOrder),['乙','甲','旁白']);assert.equal(h.events.filter(e=>e[0]==='rows'||e[0]==='order').length,0);assert.equal(h.p.savingRole,false);assert.deepEqual(plain(h.events.at(-1)),['toast','人物删除失败，请重试']);
});
test('action height tracks each visible role identity and never creates unstable or too-small touch geometry',()=>{
 const ctx={appUiText:v=>v};vm.runInNewContext(stripTypeScriptTypes('class P{'+['captureRoleSwipeHeight','roleSwipeHeight'].map(method).join('\n')+'};globalThis.P=P;'),ctx);
 const p=Object.assign(new ctx.P(),{roleSwipeHeights:new Map(),disposed:false});
 assert.equal(p.roleSwipeHeight('甲'),56);assert.equal(p.roleSwipeHeight('乙'),56);
 p.captureRoleSwipeHeight('甲',67.2);assert.equal(p.roleSwipeHeight('甲'),67);assert.equal(p.roleSwipeHeight('乙'),56);
 const stable=p.roleSwipeHeights;p.captureRoleSwipeHeight('甲',67.1);assert.equal(p.roleSwipeHeights,stable);
 p.captureRoleSwipeHeight('乙',34);assert.equal(p.roleSwipeHeight('乙'),48);
 p.captureRoleSwipeHeight('甲',NaN);p.captureRoleSwipeHeight('甲',0);p.captureRoleSwipeHeight('旁白',90);assert.equal(p.roleSwipeHeight('甲'),67);assert.equal(p.roleSwipeHeights.has('旁白'),false);
 p.disposed=true;p.captureRoleSwipeHeight('甲',88);assert.equal(p.roleSwipeHeight('甲'),67);
});
test('only the listening list uses neutral gray canvas and contrasting rounded role cards, keeping dark theme compatible',()=>{
 const ctx={appUiText:v=>v};vm.runInNewContext(stripTypeScriptTypes('class P{'+['roleListSurface','roleCardSurface'].map(method).join('\n')+'};globalThis.P=P;'),ctx);
 const p=Object.assign(new ctx.P(),{tv:()=>({dark:false,bg:'#F1F3F5',surface:'#ffffff',surfaceAlt:'#F1F3F5'})});
 assert.equal(p.roleListSurface(),'#F1F3F5');assert.equal(p.roleCardSurface(),'#ffffff');
 p.tv=()=>({dark:true,bg:'#121212',surface:'#1e1e1e',surfaceAlt:'#292929'});
 assert.equal(p.roleListSurface(),'#1e1e1e');assert.equal(p.roleCardSurface(),'#292929');
 const row=src.slice(src.indexOf('@Builder roleRow('),src.indexOf('@Builder listView('));
 const list=src.slice(src.indexOf('@Builder listView('),src.indexOf('@Builder roleSortView('));
 assert.match(row,/backgroundColor\(this\.roleCardSurface\(\)\)\.borderRadius\(18\)/);
 assert.match(list,/backgroundColor\(this\.roleListSurface\(\)\)/);
});