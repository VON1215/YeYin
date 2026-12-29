import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const readProfile = (name) => JSON.parse(fs.readFileSync(new URL(`../${name}/build-profile.json5`, import.meta.url), 'utf8').replace(/,\s*([}\]])/g, '$1'));
const release = (p) => p.buildOptionSet.find(x => x.name === 'release');
const binder = (p) => p.buildModeBinder.find(x => x.buildModeName === 'release').mappings;

test('formal Release excludes x86_64 libraries without affecting debug or removing native dependencies', () => {
  const entry = readProfile('entry');
  assert.deepEqual(release(entry).nativeLib.filter.excludes, ['**/x86_64/*.so']);
  assert.equal(entry.buildOption.nativeLib?.filter, undefined);
  assert.deepEqual(binder(entry), [{ targetName: 'default', buildOptionName: 'release' }]);
  const dependencies = JSON.parse(fs.readFileSync(new URL('../entry/oh-package.json5', import.meta.url), 'utf8')).dependencies;
  assert.equal(dependencies['@devzeng/quickjs'], 'file:../quickjs');
  assert.equal(dependencies.sherpa_onnx, '1.13.3');
});

test('QuickJS Release compiles ARM64 only, preserving dual debug native build and existing release stripping', () => {
  const quickjs = readProfile('quickjs');
  assert.deepEqual(quickjs.buildOption.externalNativeOptions.abiFilters, ['arm64-v8a', 'x86_64']);
  assert.deepEqual(release(quickjs).externalNativeOptions.abiFilters, ['arm64-v8a']);
  assert.equal(release(quickjs).externalNativeOptions.path, quickjs.buildOption.externalNativeOptions.path);
  assert.deepEqual(release(quickjs).nativeLib.filter.excludes, ['**/x86_64/*.so']);
  assert.equal(release(quickjs).nativeLib.debugSymbol.strip, true);
  assert.deepEqual(binder(quickjs), [{ targetName: 'default', buildOptionName: 'release' }]);
});