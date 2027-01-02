import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const src=(n,p='pages')=>fs.readFileSync('entry/src/main/ets/'+p+'/'+n+'.ets','utf8');
test('prelaunch fields use paired ink and placeholders, primary action uses onPrimary',()=>{
 for(const [n,ids] of [['AnalysisSettings',['analysisName','analysisBase','analysisKey']],['VoiceManager',['voiceEditName','voiceEditDescription','voiceEditEndpoint','voiceEditModel','voiceEditId','voiceEditKey','voiceSearch']],['ReplacementRules',['globalRuleFrom','globalRuleTo']]])for(const id of ids){const line=src(n).split('\n').find(l=>l.includes(".id('"+id+"')"));assert.match(line,/fontColor\(this.tv\(\).text\).*placeholderColor\(this.tv\(\).muted\)/,id);}
 for(const [n,id] of [['ReplacementRules','globalRuleSave'],['ReadingRecords','readingRecordsRetry']])assert.match(src(n).split('\n').find(l=>l.includes(".id('"+id+"')")),/fontColor\(this.tv\(\).onPrimary\)/);
});
test('guard busy sheet dismissal and keep fixed save reachable',()=>{
 for(const n of ['VoiceManager','ReplacementRules']){const s=src(n);assert.match(s,/onWillDismiss: \(action: DismissSheetAction\).*action.dismiss\(\)/);assert.match(s,/Scroll\(\)/);}
});
test('status is not always danger and common records decoration neutral',()=>{
 for(const n of ['AnalysisSettings','ReplacementRules'])assert.match(src(n),/this.statusError \? this.tv\(\).dangerText : this.tv\(\).muted/);
 assert.match(src('ReadingRecords'),/id\('readingRecordsSummary'\).*backgroundColor\(this.tv\(\).surface\)/);
 assert.match(src('ReadingRecords'),/Stack\(\) \{ AppIcon\(\{ name: 'book-open', iconSize: 26 \}\) \}.*backgroundColor\(Color.Transparent\)/);
});
test('accessibility and dialog pending guards',()=>{
 assert.match(src('PageHeader','components'),/id\('pageBack'\).*accessibilityText/);
 const v=src('VoiceManager');assert.match(v,/Checkbox\(\{ name: voice.id \}\).*accessibilityText/);assert.match(v,/Toggle\(\{ type: ToggleType.Switch.*accessibilityText/);assert.match(v,/async bulk[\s\S]*?if \(remove\)[\s\S]*?showDialog/);const remove=v.slice(v.indexOf('private async remove('),v.indexOf('private ',v.indexOf('private async remove(')+8));
 const bulk=v.slice(v.indexOf('private async bulk('),v.indexOf('private ',v.indexOf('private async bulk(')+8));
 assert.match(remove,/if \(this.removing \|\| this.batchBusy \|\| this.catalogPending\) \{ return; \}/);
 assert.match(bulk,/if \(this.batchBusy \|\| this.removing \|\| this.catalogPending \|\| this.httpConsentBusy \|\| !this.selected.length\) \{ return; \}/);
 assert.ok(remove.indexOf('if (this.removing')<remove.indexOf('showDialog'));
 assert.ok(bulk.indexOf('if (this.batchBusy')<bulk.indexOf('showDialog'));
 assert.match(src('CastLibrary'),/if \(this.clearing\)/);
});

test('fixed-sample voice preview does not request private-text consent and stale route cannot send',()=>{
 const v=src('VoiceManager');
 const p=v.slice(v.indexOf('private async preview('),v.indexOf('private async dropVoice'));
 assert.match(p,/if \(this.previewConsentPending \|\| this.httpConsentBusy\) \{ return; \}/);
 assert.doesNotMatch(p,/confirmRemoteSpeech|showDialog/);assert.match(p,/Speech.previewImportedSample/);
 assert.match(p,/const active = \(\): boolean => this\.pageShown && this\.previewSeq===seq && generation===this\.voiceLoadGeneration/);
 assert.match(p,/if \(!await requestGenerationLogin\([^\n]*, active, [^\n]*\)\) \{ return; \}/);
 assert.match(p,/if \(!active\(\)\) \{ return; \}[\s\S]*?await Speech\.previewConcurrent/);
 assert.match(v,/private hidePage\(\): void \{[\s\S]{0,700}this.pageShown = false;[^\n]*this.previewSeq\+\+;[^\n]*Speech.stopPreview\(\)/);
 assert.match(v,/private activeChanged\(\)[^\n]*!this.active && this.pageShown[^\n]*this.hidePage\(\)/);
 const speech=src('Speech','service');
 assert.match(speech,/const text = VOICE_PREVIEW_SAMPLE;[\s\S]*?await stopping;\s*GeneratedServiceGate\.assert\(generationAccount\);\s*if \(gen !== Speech.previewGeneration\) \{ return; \}/);
 assert.match(speech,/if \(!stillValid\(\)\) \{ throw new Error\(/);
 assert.match(speech,/\(previewGen > 0 \|\| samplePreview\) && text === VOICE_PREVIEW_SAMPLE \? await Plugins.previewSample/);
});
test('voice editor keeps one reachable save action and a separately scrollable validation message',()=>{
 const source=src('VoiceManager');
 const editor=source.slice(source.indexOf('@Builder editor()'),source.indexOf('@Builder voiceCard('));
 const formStart=editor.indexOf('Scroll()');
 const formEnd=editor.indexOf('constraintSize({ maxHeight: this.voiceEditorBodyMaxHeight() })');
 const error=editor.indexOf(".id('voiceEditError')");
 const save=editor.indexOf(".id('voiceEditSave')");
 assert.ok(save>=0 && save<formStart && formStart<formEnd && formEnd<error);
 assert.equal((editor.match(/\.id\('voiceEditSave'\)/g)||[]).length,1);
 assert.doesNotMatch(editor,/voiceEditClose/);
 assert.match(editor.split('\n').find(line=>line.includes(".id('voiceEditSave')")),/\.width\(44\)\.height\(44\).*\.enabled\(!this.editSaving\).*\.accessibilityText\([^\n]*保存音色设置[^\n]*\.onClick\(\(\) => this.save\(\)\)/);
 const errorBody=editor.slice(formEnd);
 assert.match(errorBody,/if \(this.editError\) \{\s*Scroll\(\)/);
 assert.match(errorBody,/accessibilityText\([^\n]*this.editError\)/);
 assert.match(errorBody,/constraintSize\(\{ maxHeight: 84 \}\)/);
 assert.doesNotMatch(errorBody,/maxLines\(|TextOverflow.Ellipsis/);
 assert.match(source,/\.bindSheet\(\$\$this.editVisible, this.editor\(\), \{ height: SheetSize.FIT_CONTENT, showClose: false, keyboardAvoidMode: SheetKeyboardAvoidMode.TRANSLATE_AND_RESIZE/);
 assert.match(source,/onWillDismiss: \(action: DismissSheetAction\): void => \{ if \(!this.editSaving\) \{ this.editVisible = false; action.dismiss\(\); \} \}/);
});
