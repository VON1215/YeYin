import {test} from 'node:test';import assert from 'node:assert/strict';
import {hsvHex,hexHsv,wheelColor} from '../entry/src/main/ets/service/ColorValues.ts';
test('color wheel converts hue, saturation and brightness without losing saved RGB',()=>{
 for(const hex of ['#ffffff','#000000','#ff0000','#ffff00','#00ff00','#00ffff','#0000ff','#ff00ff','#dce6c9','#347ca6']){const c=hexHsv(hex);assert.equal(hsvHex(c.h,c.s,c.v),hex);}
 assert.equal(hsvHex(360,1,1),'#ff0000');assert.equal(hsvHex(-120,1,1),'#0000ff');
 assert.equal(hsvHex(60,2,2),'#ffff00');assert.equal(hsvHex(80,0,0),'#000000');
 assert.equal(wheelColor(0,0,100).s,0);assert.equal(wheelColor(100,0,100).h,0);assert.equal(wheelColor(0,100,100).h,90);
 assert.equal(wheelColor(0,-200,100).s,1);assert.equal(wheelColor(0,-200,100).h,270);
});
