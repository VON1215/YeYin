import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const source=readFileSync(new URL('../entry/src/main/ets/pages/Settings.ets',import.meta.url),'utf8');
test('verified avatar paint is exclusive; no placeholder behind a cached image and stale error cannot clear a newer source',()=>{
 const b=source.slice(source.indexOf('@Builder huaweiProfileAvatar('),source.indexOf('@Builder accountEntryCard()'));
 assert.match(b,/huaweiProfileAvatar\(size: number\)/);
 assert.match(b,/if \(this.accountAppActive && this.huaweiAccountStatus.phase === 'authorized' && this.huaweiAvatar && this.huaweiAccountStatus.profilePhase !== 'denied' && this.huaweiAvatarGeneration === HuaweiAccount.sessionGeneration\(\)\)/);
 assert.match(b,/ForEach\(\[this.huaweiAvatarRenderKey\(\)\]/);
 assert.match(b,/Image\(this.huaweiAvatar as image.PixelMap\)/);
 assert.match(b,/onError\(\(\) => \{ if \(key === this.huaweiAvatarRenderKey\(\) && this.accountAppActive && this.huaweiAvatarGeneration === HuaweiAccount.sessionGeneration\(\)\)/);
 assert.match(b,/\} else \{\s*AppIcon\(/);
 assert.equal((b.match(/AppIcon\(/g)||[]).length,1);
 assert.ok(b.indexOf('AppIcon(')>b.indexOf('Image('));
});