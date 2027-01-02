import {test} from 'node:test';import assert from 'node:assert/strict';
import {readFileSync,readdirSync,statSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {shelfManageLabel} from '../entry/src/main/ets/service/ShelfMenu.ts';
const sourceRoot=fileURLToPath(new URL('../entry/src/main/ets/',import.meta.url));
function etsSources(dir){return readdirSync(dir).flatMap((name)=>{const path=join(dir,name);return statSync(path).isDirectory()?etsSources(path):path.endsWith('.ets')?[path]:[];});}
test('shelf management entry reads 书架管理 and its active state stays consistent as 完成书架管理',()=>{
 assert.equal(shelfManageLabel(false),'书架管理');
 assert.equal(shelfManageLabel(true),'完成书架管理');
 assert.ok(!shelfManageLabel(false).includes('管理书架'));
 assert.ok(shelfManageLabel(true).includes(shelfManageLabel(false)));
});
test('shelf menu renders the shared label for its management toggle and the legacy 管理书架 wording is gone from app sources',()=>{
 const index=readFileSync(join(sourceRoot,'pages','Index.ets'),'utf8');
 const entry=index.match(/MenuItem\(\{\s*content:\s*shelfManageLabel\(this\.managing, this\.appUiLanguage \|\| this\.shelfUiLanguage\)\s*\}\)\.id\('shelfManage'\)\.enabled\(!this\.busy\)\.onClick\(\(\)\s*=>\s*\{([\s\S]*?)\}\)/);
 assert.ok(entry,'shelf menu should render shelfManageLabel(this.managing) in the shelfManage entry');
 assert.match(entry[1],/if \(this\.managing\) \{ this\.endManage\(\); \} else \{ this\.changeManagement\(true, \[\]\); \}/);
 assert.match(index,/private endManage\(\): void \{ this\.changeManagement\(false, \[\]\); \}/);
 assert.match(index,/this\.managing = open; this\.selected = open \? selected : \[\];/);
 const legacy=etsSources(sourceRoot).filter((file)=>readFileSync(file,'utf8').includes('管理书架'));
 assert.deepEqual(legacy,[],'legacy 管理书架 wording should not remain in app sources');
});
