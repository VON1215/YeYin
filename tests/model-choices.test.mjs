import {test} from 'node:test';import assert from 'node:assert/strict';
import {uniqueModelIds} from '../entry/src/main/ets/service/ModelChoices.ts';
test('model choices discard duplicate and blank ids while retaining distinct models and server order',()=>{
 assert.deepEqual(uniqueModelIds(['deepseek-flash',' deepseek-flash ','deepseek-reasoner','',null,8,'a','a']),['deepseek-flash','deepseek-reasoner','a']);
});
