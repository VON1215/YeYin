import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { bundleScript } from '../entry/src/main/ets/service/PluginBundle.ts';
test('a plugin resolves relative modules and exports its actual synthesis function', () => {
  const modules = new Map([
    ['src/voices.js', 'export const voice = "test";'],
    ['src/index.js', 'import { voice } from "./voices.js"; export function synthesize(p) { return voice + ":" + p.text; }']
  ]);
  const context = vm.createContext({});
  vm.runInContext(bundleScript(modules, 'src/index.js'), context);
  assert.equal(vm.runInContext('__plugin.synthesize({text:"你好"})', context), 'test:你好');
});
test('plugin module imports cannot escape the package or use external modules', () => {
  for (const path of ['../../private.js', 'https://example.com/code.js']) {
    assert.throws(() => bundleScript(new Map([['src/index.js', `import { x } from "${path}"; export const result = x;`]]), 'src/index.js'), /路径|模块/);
  }
});
