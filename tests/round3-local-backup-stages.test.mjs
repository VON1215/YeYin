import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const page=fs.readFileSync(new URL('../entry/src/main/ets/pages/DataStorage.ets',import.meta.url),'utf8');
const localExport=page.slice(page.indexOf('private async exportCompositeV3'),page.indexOf('private duokanProgressText'));
const localImport=page.slice(page.indexOf('private async importCompositeV3'),page.indexOf('  build()'));

test('local backup uses factual stages before actual asynchronous work rather than estimated progress',()=>{
 assert.match(localExport,/Preparing backup…[\s\S]*ReadingDataCompositeOperationsV3\.snapshot[\s\S]*Writing backup…[\s\S]*LocalReadingDataFileV4\.writeFile/);
 assert.match(localImport,/Reading backup…[\s\S]*detectFileKind[\s\S]*Validating data…[\s\S]*ReadingDataCompositeOperationsV3\.preview[\s\S]*answer\.index!==1\|\|!active\(\)[\s\S]*Rechecking and merging…[\s\S]*restoreLocal[\s\S]*Refreshing results…[\s\S]*refreshUnresolvedCount/);
 assert.match(localImport,/finally\{if\(generation===this\.generation\)\{this\.busy=false;this\.duokanConverting=false;this\.operationStage='';\}\}/);
 assert.match(page,/LoadingProgress\(\)[\s\S]*this\.operationStage\|\|this\.v3/);
 assert.doesNotMatch(localImport,/setInterval\(|Math\.random\(/);
});

