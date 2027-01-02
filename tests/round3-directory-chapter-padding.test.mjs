import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readUiContractSource as readFileSync } from './ui-contract-source.mjs';
import { stripTypeScriptTypes } from 'node:module';
import vm from 'node:vm';
const reader=readFileSync(new URL('../entry/src/main/ets/pages/Reader.ets',import.meta.url),'utf8');
const slice=(a,b)=>{const start=reader.indexOf(a),end=reader.indexOf(b,start+1);assert.ok(start>=0&&end>start,a);return reader.slice(start,end);};
test('directory chapter rows use slightly narrower 20vp symmetric insets with depth applied inside the row',()=>{
 const group=slice('@Builder tocGroupRow','@Builder tocLeafRow');
 const leaf=slice('@Builder tocLeafRow','@Builder directoryDetailState');
 const catalog=slice('@Builder catalog','@Builder adjust');
 assert.match(group,/\.padding\(\{ left: 8, right: 8, top: 1, bottom: 1 \}\)/);
 assert.match(catalog,/\.id\('tocGroup_' \+ entry\.id\)\.margin\(\{ left: 12, right: 12, top: 4, bottom: 3 \}\)/);
 assert.match(leaf,/\.padding\(\{ left: 20, right: 20 \}\)/);
 assert.match(group,/if \(entry\.depth > 0\) \{[\s\S]{0,120}Blank\(\)\.width\(Math\.min\(entry\.depth, 3\) \* 14\)/);
 assert.match(leaf,/if \(entry\.depth > 0\) \{[\s\S]{0,120}Blank\(\)\.width\(Math\.min\(entry\.depth, 4\) \* 14\)/);
 assert.match(group,/\.id\('tocToggle_' \+ entry\.id\)\s*\.width\(44\)\s*\.height\(44\)/);
 assert.match(leaf,/\.constraintSize\(\{ minHeight: 48 \}\)/);
 assert.match(leaf,/this\.navigateChapter\(entry\.chapter, entry\.paragraph, entry\.character\)/);
 assert.match(leaf,/\.maxLines\(2\)\.textOverflow\(\{ overflow: TextOverflow\.Ellipsis \}\)/);
 assert.match(group,/\.maxLines\(2\)\.textOverflow\(\{ overflow: TextOverflow\.Ellipsis \}\)/);
 assert.match(catalog,/\.id\('directoryDrawer'\)\.width\('100%'\)\.height\(READER_DIRECTORY_HEIGHT_PERCENT\)/);
 // One divider under the inner row spans title AND page label, while
 // the hit target and outer row retain 20vp symmetric insets.
 assert.match(leaf,/Text\(this.tocPageLabel\(entry.chapter\)\)[^\n]*\s*\}\.padding\(\{ top: 10, bottom: 10 \}\)\.width\('100%'\)\.constraintSize\(\{ minHeight: 48 \}\)\.border\(\{ width: \{ bottom: 0.5 \}, color: this.tv\(\).border \}\)/);
 assert.match(leaf,/\}\.padding\(\{ left: 20, right: 20 \}\)\.width\('100%'\)\.borderRadius\(12\)\.stateStyles/);
 assert.doesNotMatch(leaf,/Text\(this.displayText\(entry.title\)\)[^\n]*\.border\(/);
 assert.doesNotMatch(leaf,/left: 48 \+/);
});
test('directory notes render the stored chapter ordinal before quote and body and keep the note action',()=>{
 const note=slice('LazyForEach(this.noteSource','directoryContents_2');
 const metadata=note.indexOf('Text(this.directoryNoteChapterLabel(note))');
 assert.ok(metadata>=0);
 assert.ok(metadata<note.indexOf('Text(note.quote)'));assert.ok(note.indexOf('Text(note.quote)')<note.indexOf('Text(note.text)'));
 assert.match(note,/\.id\('directoryNoteChapter_' \+ note\.id\)/);
 assert.match(note,/this\.navigateChapter\(note\.chapter, note\.paragraph, note\.character\)/);
 assert.match(note,/name: 'trash-2'[\s\S]*?\.width\(44\)\.height\(44\)[\s\S]*?this\.deleteDirectoryEntry\(note\.id, true\)/);
 const code=slice('private directoryNoteChapterLabel(', '  @Builder catalog').trim().replace(/^private \w+\(/,'function(');
 const label=vm.runInNewContext(stripTypeScriptTypes('('+code.replace(/\): string/,' )')+')'),{});
 const ctx={book:{chapters:[{}, {}, {}]}};
 assert.equal(label.call(ctx,{chapter:0}),'第1章');assert.equal(label.call(ctx,{chapter:2}),'第3章');
 assert.equal(label.call(ctx,{chapter:-1}),'章节未知');assert.equal(label.call(ctx,{chapter:3}),'章节未知');
});

test('bookmark and note delete buttons use neutral rounded action backgrounds only in the default app white theme',()=>{
 const reader=readFileSync(new URL('../entry/src/main/ets/pages/Reader.ets',import.meta.url),'utf8');
 for(const label of ['删除书签','删除笔记']){
  const line=reader.split('\n').find(l=>l.includes("accessibilityText('"+label+"')")&&l.includes("name: 'trash-2'"));
  assert.ok(line);
  assert.match(line,/tone: this\.appUiThemeKey === APP_UI_THEME_KEY \? 'normal' : 'danger'/);
  assert.match(line,/\.backgroundColor\(this\.appUiThemeKey === APP_UI_THEME_KEY \? this\.tv\(\)\.surface : Color\.Transparent\)/);
  assert.match(line,/\.border\(\{ width: this\.appUiThemeKey === APP_UI_THEME_KEY \? 1 : 0, color: this\.tv\(\)\.border \}\)/);
  assert.match(line,/\.width\(44\)\.height\(44\)/);
  assert.match(line,/\.onClick\(\(\) => this\.deleteDirectoryEntry\(/);
 }
});