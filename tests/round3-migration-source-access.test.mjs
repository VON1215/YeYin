import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import vm from 'node:vm';
const ID='a'.repeat(64);
const original={id:ID,parserVersion:4,uri:'/authorized/root/example.txt',sourceRoot:'file://authorized-root',fingerprint:'200:11',chapters:[{start:0,end:200}]};
function harness({identity=ID,info='200:11',resolved='file://authorized-root/example.txt',cancelAfter='',activationFails=false}={}){
 const events=[];let active=true;
 function event(e){events.push(e);if(e===cancelAfter)active=false;}
 const fileShare={OperationMode:{READ_MODE:1},async activatePermission(records){assert.equal(records.length,1);assert.equal(records[0].operationMode,1);event('activate:'+records[0].uri);if(activationFails)throw Error('Already active');}};
 const BookTasks={async source(uri,root){event('source:'+root);assert.equal(uri,original.uri);return resolved;},async info(uri){event('info:'+uri);return info;},async identity(uri){event('identity:'+uri);return identity;}};
 const text=readFileSync(new URL('../entry/src/main/ets/service/BookSourceAccess.ets',import.meta.url),'utf8').replace(/^import[^;]+;\s*/gm,'').replace(/^export /gm,'');
 const context={fileShare,BookTasks};vm.createContext(context);vm.runInContext(stripTypeScriptTypes(text)+';globalThis.Access=BookSourceAccess;',context);
 return{access:context.Access,events,guard:()=>active};
}
test('activates only persisted READ roots and authorized URI, verifies actual fingerprint and SHA, keeps original index immutable',async()=>{
 const h=harness();const before=JSON.stringify(original);
 const book=await h.access.validationSource(original,original.sourceRoot,h.guard);
 assert.ok(book);assert.equal(book.uri,'file://authorized-root/example.txt');assert.equal(book.parserVersion,4);
 assert.equal(JSON.stringify(original),before);
 assert.deepEqual(h.events,['activate:file://authorized-root','source:file://authorized-root','activate:file://authorized-root/example.txt','info:file://authorized-root/example.txt','identity:file://authorized-root/example.txt','info:file://authorized-root/example.txt']);
 assert.equal(await h.access.fingerprintCurrent(book,h.guard),true);
});
test('invalid access cannot be reconstructed from cache and fingerprint or SHA mismatch is rejected',async()=>{
 for(const opts of [{identity:'b'.repeat(64)},{info:'200:12'}]){
  const h=harness(opts);assert.equal(await h.access.validationSource({...original,format:'epub',cache:'cached'},original.sourceRoot,h.guard),undefined);
 }
 const h=harness();assert.equal(await h.access.validationSource({...original,fingerprint:''},original.sourceRoot,h.guard),undefined);
});
test('already active permission rejection is not authorization proof, but verified real read may succeed',async()=>{
 const h=harness({activationFails:true});assert.ok(await h.access.validationSource(original,original.sourceRoot,h.guard));
});
test('guard checks after every I/O and prevents further source validation on cancellation',async()=>{
 const h=harness({cancelAfter:'source:file://authorized-root'});
 await assert.rejects(h.access.validationSource(original,original.sourceRoot,h.guard),/canceled/i);
 assert.deepEqual(h.events,['activate:file://authorized-root','source:file://authorized-root']);
});
test('store integrates exact source checks with no call to mutating Library.prepare; mode is threaded to validator',()=>{
 const code=readFileSync(new URL('../entry/src/main/ets/service/ReadingDataArchiveStore.ets',import.meta.url),'utf8');
 assert.match(code,/BookSourceAccess\.validationSource\(/);
 assert.match(code,/BookSourceAccess\.fingerprintCurrent\(/);
 assert.match(code,/PendingReadingDataV2\.anchorsValid\(validatedSource,plan\.next,guard,completeLocalValidation\)/);
 assert.doesNotMatch(code,/Library\.prepare\(/);
 assert.match(code,/SELECT root_uri FROM folder_books WHERE book_id=\?/);
});
