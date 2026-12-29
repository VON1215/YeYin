import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { stripTypeScriptTypes } from 'node:module';
const read=p=>fs.readFileSync(new URL('../entry/src/main/ets/'+p,import.meta.url),'utf8');
const records=read('pages/ReadingRecords.ets'), central=read('navigation/CentralDestination.ets'), index=read('pages/Index.ets'), settings=read('pages/Settings.ets');
const method=(name)=>{const a=records.indexOf('  private '+name+'(');assert.ok(a>=0);let next=/\n  (?:private |@Builder|build\()/g;next.lastIndex=a+4;return records.slice(a,next.exec(records).index);};
test('both routes remain official Navigation and reading record data load waits for native shown',()=>{
 assert.match(index,/nativeRoute\(name:AppRouteName\):boolean\{[^\n]*name==='ReadingRecords'/);
 assert.match(index,/await this\.stack\.pushDestination\(\{name:name,param:entry\}\)/);
 assert.match(settings,/this\.rulesPath\.pushPath\(\{ name, param: params \}\)/);
 assert.match(central,/ReadingRecordsBody\([^\n]*navigationShown:this\.readingRecordsShown/);
 assert.match(central,/\.onShown\(\(\):void=>\{this\.shown\(\);if\(this\.name==='ReadingRecords'\)\{this\.readingRecordsShown=true;/);
 assert.match(central,/private hidden\(\):void\{this\.readingRecordsShown=false/);
 assert.doesNotMatch(central,/customNavContentTransition|animateTo\(/);
 const ctx={};vm.runInNewContext(stripTypeScriptTypes('class Panel{'+['onNavigationShownChanged','hidePage'].map(method).join('\n')+'} globalThis.Panel=Panel;'),ctx);
 const p=new ctx.Panel();Object.assign(p,{pageShown:true,navigationShown:false,initialLoadStarted:false,recordLoadGeneration:0,closes:0,loads:0,closeDetails(){this.closes++},load(){this.loads++}});
 p.onNavigationShownChanged();assert.equal(p.loads,0);p.navigationShown=true;p.onNavigationShownChanged();p.onNavigationShownChanged();assert.equal(p.loads,1);
 p.hidePage();assert.equal(p.recordLoadGeneration,1);p.onNavigationShownChanged();assert.equal(p.loads,1);
 p.pageShown=true;p.navigationShown=false;p.onNavigationShownChanged();assert.equal(p.loads,1);p.navigationShown=true;p.onNavigationShownChanged();assert.equal(p.loads,2);
});
test('record cards use bounded native lazy list and update data source consistently after load/count edits',()=>{
 assert.match(records,/LazyForEach\(this\.recordSource,[\s\S]{0,500}\.cachedCount\(2\)/);
 assert.match(records,/this\.records = records; this\.recordSource\.replace\(records\)/);
 assert.match(records,/private updateAnnotationCount[\s\S]*?this\.recordSource\.replace\(this\.records\)/);
 assert.doesNotMatch(records,/ForEach\(this\.records,/);
 assert.match(records,/record\.book\.id \+ ':' \+ index \+ ':' \+ record\.readMs/);
});
test('shelf menu dispatches one native page push in the click transaction, stale intents rejected',async()=>{
 assert.match(index,/\.id\('shelfReadingRecords'\)\.onClick\(\(\) => this\.requestShelfMenuPage\('ReadingRecords'\)\)/);
 const start=index.indexOf('  private requestShelfMenuPage('),end=index.indexOf('  private shelfMenuOptions(',start);
 assert.ok(start>=0&&end>start);
 const context=vm.createContext({ReadingRecordsWarm:{claim(){},clear(){}}});vm.runInContext(stripTypeScriptTypes('class Shelf{'+index.slice(start,end)+'};globalThis.Shelf=Shelf;'),context);
 const pushed=[];let owner=true;
 const shelf=Object.assign(new context.Shelf(),{foreground:true,disposed:false,pendingSortSheet:false,sortSheet:false,
  showingFolder:()=>false,route:{active:()=>owner,push:async name=>{pushed.push(name);owner=false;}}});
 shelf.requestShelfMenuPage('ReadingRecords');shelf.requestShelfMenuPage('Settings');assert.deepEqual(pushed,['ReadingRecords']);
 owner=true;shelf.foreground=false;shelf.requestShelfMenuPage('Settings');assert.deepEqual(pushed,['ReadingRecords']);
 shelf.foreground=true;shelf.pendingSortSheet=true;shelf.requestShelfMenuPage('Settings');assert.deepEqual(pushed,['ReadingRecords']);
 shelf.pendingSortSheet=false;shelf.requestShelfMenuPage('Settings');assert.deepEqual(pushed,['ReadingRecords','Settings']);
});
