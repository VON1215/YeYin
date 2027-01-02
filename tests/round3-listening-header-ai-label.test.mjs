import {test} from 'node:test';
import assert from 'node:assert/strict';
import { readUiContractSource as readFileSync } from './ui-contract-source.mjs';
const src=f=>readFileSync(new URL('../entry/src/main/ets/'+f,import.meta.url),'utf8');
const panel=src('components/ListeningPanel.ets'),reader=src('pages/Reader.ets');
const header=panel.slice(panel.indexOf('@Builder panelHeader('),panel.indexOf('@Builder highlightRow('));
test('listening panel header title uses same 16fp medium level as reader More; keeps fixed header and button dimensions',()=>{
 assert.match(header,/Text\(appUiText\(title, this.appUiLanguage\)\).fontSize\(16\).fontWeight\(FontWeight.Medium\)/);
 assert.match(reader,/@Builder panelHeader\(title: string,[\s\S]{0,100}Text\(appUiText\(title, this.appUiLanguage\)\).fontSize\(16\).fontWeight\(FontWeight.Medium\)/);
 assert.match(reader,/Text\(this.styleSection === 1 [^\n]+\).fontSize\(16\)/);
 assert.match(header,/id\('listeningPanelClose'\)[\s\S]{0,80}\.width\(44\)\s*\.height\(44\)/);
 assert.match(header,/\}.width\('100%'\).height\(48\)/);
});
test('idle title annotation is removed; actual synthesis during playback/preview still has a clear nonshrinking label and accessible audition',()=>{
 assert.doesNotMatch(header,/试听音频为AI生成/);
 assert.match(header,/if \(this.previewPlaying\) \{\s*Text\('AI生成'\).id\('listeningAiAudioLabel'\)[^\n]*flexShrink\(0\)/);
 assert.match(header,/Text\(subtitle\)[^\n]*textOverflow\(\{ overflow: TextOverflow.Ellipsis \}\).layoutWeight\(1\)/);
 assert.match(panel,/this.previewPlaying = true;[\s\S]{0,240}Speech.previewConcurrent/);
 assert.match(panel,/finally \{\s*if \(this.previewSeq === seq\) \{[\s\S]{0,200}this.previewPlaying = false;/);
 assert.match(panel,/accessibilityText\([^\n]*试听[^\n]*AI生成/);
 assert.doesNotMatch(panel,/if \(this.cast.aiAnalysis === true\) \{ Text\('AI生成'\)/);
});
