import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {stripTypeScriptTypes} from 'node:module';
import {READER_FLOATING_SHEET_SIDE} from '../entry/src/main/ets/model/ReaderPanelLayout.ts';
const s=fs.readFileSync('entry/src/main/ets/pages/Settings.ets','utf8');
function builder(name){const a=s.indexOf('@Builder '+name+'()'),b=s.indexOf('\n  @Builder ',a+1);assert.ok(a>=0,name);return s.slice(a,b);}
test('account page anchors one capped equal-width card column in a full-width aligned Scroll child',()=>{
 const p=builder('accountPage');assert.match(p,/Scroll\(\) \{\s*Column\(\) \{\s*Column\(\{ space: 10 \}\)/);
 assert.match(p,/width\('100%'\)\.constraintSize\(\{ maxWidth: SETTINGS_CARD_MAX_WIDTH \}\)\.alignItems\(HorizontalAlign.Center\)[\s\S]*?width\('100%'\)\.alignItems\(HorizontalAlign.Center\)/);
 assert.doesNotMatch(p,/alignSelf\(ItemAlign.Center\)|\.align\(Alignment.TopStart\)/);
 assert.match(p,/\.padding\(\{ left: READER_FLOATING_SHEET_SIDE, right: READER_FLOATING_SHEET_SIDE, top: 8, bottom: 24 \}\)[^\n]*\.align\(Alignment.Top\)/);
 for(const id of ['webDavEntry','dataStorageEntry'])assert.match(p,new RegExp("id\\('"+id+"'\\)\\.width\\('100%'\\)"));
 const cap=Number(s.match(/const SETTINGS_CARD_MAX_WIDTH: number = (\d+)/)[1]);assert.equal(cap,480);
 const gutter=READER_FLOATING_SHEET_SIDE;assert.equal(gutter,10);
 for(const width of [280,320,360,393,430,600]){const available=width-2*gutter,cardWidth=Math.min(available,cap);const left=(width-cardWidth)/2;assert.equal(left,width-left-cardWidth);assert.ok(left>=gutter);}

});
test('long authorization state grows vertically inside weighted column; spinner and chevron share slot',()=>{
 const a=builder('huaweiAccountCard'),p=builder('huaweiProgressSyncCard');
 assert.match(a,/Text\(this.huaweiAccountSubtitle\(\)\)[^\n]*\.wordBreak\(WordBreak.BREAK_WORD\)/);
 assert.doesNotMatch(a,/\.maxLines\(/);
 assert.match(a,/\.layoutWeight\(1\)[\s\S]*?Stack\(\{ alignContent: Alignment.Center \}\)[\s\S]*?LoadingProgress[\s\S]*?chevron-right[\s\S]*?width\(24\)\.height\(24\)/);
 assert.match(a,/id\('huaweiAccountEntry'\)\.width\('100%'\).*constraintSize\(\{ minHeight: 64 \}\)/);
 assert.match(p,/Text\(this.t\(this.huaweiSyncStatus.message[^\n]*\.wordBreak\(WordBreak.BREAK_WORD\)/);
 assert.match(p,/\.width\(48\)\.height\(48\)\.justifyContent\(FlexAlign.Center\)/);
 assert.match(p,/id\('huaweiCloudSpaceSettings'\)\.constraintSize\(\{ minHeight: 44 \}\)\.width\('100%'\)/);
 assert.match(p,/id\('huaweiProgressSyncCard'\)\.width\('100%'\)/);
});
test('synthetic authorized, signed-out and long error states preserve real messages, not fixed display text',()=>{
 function method(name,next){const a=s.indexOf('  private '+name),b=s.indexOf('  private '+next,a+1);return s.slice(a,b).trim().replace(/^private \w+\(/,'function(');}
 const title=vm.runInNewContext(stripTypeScriptTypes('('+method('huaweiAccountTitle()','huaweiAccountSubtitle()')+')'),{});
 const sub=vm.runInNewContext(stripTypeScriptTypes('('+method('huaweiAccountSubtitle()','cancelProfileLoginContinuation()')+')'),{});
 for(const phase of ['signedOut','authorized','error']){const ui={t:v=>v,huaweiAccountBusy:false,huaweiAccountStatus:{phase,message:'actual status '+('long message '.repeat(30))}};
 assert.equal(sub.call(ui),ui.huaweiAccountStatus.message);assert.notEqual(title.call(ui),'');}
 const authorized={t:v=>v,huaweiAccountBusy:false,huaweiAccountStatus:{phase:'authorized',message:'已完成华为账号授权，尚未绑定同步服务'}};
 assert.equal(sub.call(authorized),'已授权华为账号');
});
