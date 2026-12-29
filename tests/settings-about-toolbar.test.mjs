import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const read=(path)=>fs.readFileSync(path,'utf8').replace(/\r\n/g,'\n');
const reader=read('entry/src/main/ets/pages/Reader.ets');
const index=read('entry/src/main/ets/pages/Index.ets');
const settings=read('entry/src/main/ets/pages/Settings.ets');
test('N43 top toolbar has no bookmark add button and search is the rightmost control',()=>{
  const start=reader.indexOf("Row() {\n            Button({ type: ButtonType.Circle }) { AppIcon({ name: 'chevron-left'");
  assert.ok(start>=0);
  const end=reader.indexOf("}.id('readerTopToolbar')",start);
  const toolbar=reader.slice(start,end);
  assert.doesNotMatch(toolbar,/addBookmark|id\('addBookmark'\)/);
  const ids=[...toolbar.matchAll(/\.id\('([^']+)'\)/g)].map(m=>m[1]);
  assert.deepEqual(ids,['readerBack','readerToolbarTitle','readerSearch']);
  assert.ok(toolbar.includes(".id('readerSearch')"));
  assert.ok(!toolbar.slice(toolbar.indexOf(".id('readerSearch')")+1).includes('Button('));
});
test('N72 listen button stays a bottom-right overlay above the chapter controls, not in the top toolbar',()=>{
  const floatStart=reader.indexOf(".id('readerFloatingListen')");
  const bottomStart=reader.indexOf(".id('readerBottomControls')");
  assert.ok(floatStart>0 && bottomStart>floatStart);
  const floating=reader.slice(floatStart,bottomStart);
  assert.match(floating,/\.id\('readerFloatingListen'\)\.width\('100%'\)\.constraintSize\(\{ maxWidth: 280 \}\)/);
  assert.match(floating,/right: 24, bottom: 14/);
  assert.match(floating,/this\.controls \? 1 : 0/);
  const topbar=reader.slice(reader.indexOf(".id('readerTopToolbar')"),reader.indexOf('Blank().hitTestBehavior'));
  assert.ok(topbar && !topbar.includes('readerFloatingListen'),'the listening card stays out of the top toolbar');
});
test('N43 pull-down bookmark and marked flag remain wired',()=>{
  assert.match(reader,/\.id\('pageBookmarkFlag'\)[^\n]*this\.bookmark\(\)/);
  assert.match(reader,/if \(!this\.selectionActive && event\.offsetY > 70\) \{ this\.bookmark\(\); \}/);
  assert.match(reader,/private async bookmark\(\): Promise<void>/);
});
test('N41 about is removed from shelf menu and placed at bottom of personal settings',()=>{
  assert.doesNotMatch(index,/关于简页阅读/);
  const menuStart=index.indexOf('@Builder menu()'); const menuEnd=index.indexOf('@Builder bookMenu',menuStart);
  assert.ok(menuStart>=0 && menuEnd>menuStart);
  const menu=index.slice(menuStart,menuEnd);
  assert.doesNotMatch(menu,/关于简页阅读|showDialog/);
  const listIdAt=settings.indexOf("id('personalSettingsList')");
  assert.ok(listIdAt>=0);
  const listStart=settings.lastIndexOf("Column({ space: 10 })",listIdAt);
  const settingsMain=settings.slice(listStart,settings.indexOf("if (this.status)",listIdAt));
  for (const id of ['mixAudioRow','shelfStyleEntry','globalRulesExpand','multiRoleExpand','appLanguageEntry','settingsAbout']) {
    assert.ok(settingsMain.includes("id('"+id+"')"),id+' must stay in personal settings');
  }
  const about=settingsMain.indexOf("id('settingsAbout')");
  assert.ok(about>settingsMain.indexOf("id('multiRoleExpand')"));
  assert.ok(settings.includes("private showAbout(): void { this.getUIContext().getRouter().pushUrl({ url: 'pages/Settings', params: { section: 'about' } }); }"));
  assert.ok(settings.includes('@Builder aboutDialog()'));
});
