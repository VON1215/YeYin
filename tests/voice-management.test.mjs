import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {stripTypeScriptTypes} from 'node:module';
import {identifiedVoiceSource,voiceFieldMissing} from '../entry/src/main/ets/service/VoiceManagement.ts';
import {chooseAssignmentVoice} from '../entry/src/main/ets/service/BuiltinVoices.ts';
import {test} from 'node:test'; import assert from 'node:assert/strict';
import {managedVoices,moveVoice} from '../entry/src/main/ets/service/VoiceManagement.ts';
test('voice sorting, disabled state, removal and edited metadata persist without mutating plugin defaults',()=>{
 const voices=[{id:'a',name:'A'},{id:'b',name:'B'},{id:'c',name:'C'}];
 const profiles=[{id:'a',name:'编辑音色',gender:'女',ages:['青年'],description:'温柔',speed:1.3,enabled:false,hidden:false},{id:'c',hidden:true}];
 const result=managedVoices(voices,profiles,['b','c','a']);
 assert.deepEqual(result.map(v=>v.id),['b','a']);assert.equal(result[1].enabled,false);assert.equal(result[1].speed,1.3);assert.equal(result[1].name,'编辑音色');assert.equal(voices[0].name,'A');
 assert.equal(managedVoices(voices,profiles,[],true).length,3);
});
test('manual voice ordering preserves all IDs and respects list boundaries',()=>{
 assert.deepEqual(moveVoice(['a','b','c'],'c',-1),['a','c','b']); assert.deepEqual(moveVoice(['a','b'],'a',-1),['a','b']);
});
test('sorting a filtered voice list moves between visible neighbours and preserves hidden rows',()=>{
 assert.deepEqual(moveVoice(['a','b','c','d'],'c',-1,['a','c']),['c','b','a','d']);
 assert.deepEqual(moveVoice(['a','b','c'],'a',-1,['a','c']),['a','b','c']);
});
test('older custom voices get safe defaults before editing and role matching',()=>{
 const [voice]=managedVoices([{id:'custom:old',name:'旧音色',provider:'openai'}],[],[]);
 assert.deepEqual(voice.ages,[]);assert.equal(voice.speed,1);assert.equal(voice.gender,'未知');assert.equal(voice.description,'');
});
test('legacy empty switch profiles keep catalogue metadata and explicit new edits remain authoritative',()=>{
 const original={id:'a',name:'艺柠',gender:'女',ages:['青年'],description:'温婉亲切'};
 const [migrated]=managedVoices([original],[{id:'a',gender:'未知',ages:[],description:'',enabled:false}],[]);
 assert.equal(migrated.gender,'女');assert.deepEqual(migrated.ages,['青年']);assert.equal(migrated.description,'温婉亲切');assert.equal(migrated.enabled,false);
 const [edited]=managedVoices([original],[{id:'a',metadataVersion:1,gender:'未知',ages:[],description:''}],[]);
 assert.equal(edited.gender,'未知');assert.deepEqual(edited.ages,[]);
});

test('name hints fill only unedited imported metadata; no person-name or conflict guess',()=>{
 const base={id:'custom:synthetic',provider:'legacy-tts',name:'男青年 · 磁性沉稳播音',enabled:false,hidden:false,endpoint:'fixture',voiceId:'synthetic'};
 const v=managedVoices([base],[],[])[0];
 assert.equal(v.gender,'男');assert.deepEqual(v.ages,['青年']);assert.equal(v.description,'沉稳、磁性、播音');assert.equal(v.enabled,false);assert.equal(v.id,base.id);assert.equal(v.endpoint,base.endpoint);assert.equal(base.gender,undefined);
 const english=managedVoices([{...base,name:'female-child bright gentle'}],[],[])[0];assert.equal(english.gender,'女');assert.deepEqual(english.ages,['儿童']);assert.equal(english.description,'温柔、清亮');
 const conflict=managedVoices([{...base,name:'男青年 / 女童'}],[],[])[0];assert.equal(conflict.gender,'未知');assert.deepEqual(conflict.ages,[]);
 const unknown=managedVoices([{...base,name:'Alex / 清亮'}],[],[])[0];assert.equal(unknown.gender,'未知');assert.deepEqual(unknown.ages,[]);assert.equal(unknown.description,'清亮');
 const explicit=managedVoices([{...base,gender:'女',ages:['中年'],description:'手动特点'}],[],[])[0];assert.equal(explicit.gender,'女');assert.deepEqual(explicit.ages,['中年']);assert.equal(explicit.description,'手动特点');
 const edited=managedVoices([base],[{id:base.id,metadataVersion:1,gender:'未知',ages:[],description:'',enabled:true}],[])[0];assert.equal(edited.gender,'未知');assert.deepEqual(edited.ages,[]);assert.equal(edited.description,'');assert.equal(edited.enabled,true);
 const legacy=managedVoices([base],[{id:base.id,gender:'未知',ages:[],description:'',enabled:true}],[])[0];assert.equal(legacy.gender,'未知');assert.deepEqual(legacy.ages,[]);
 const declared=managedVoices([{...base,gender:'未知',ages:[],description:'',metadataDeclared:['gender','ages','description']}],[],[])[0];assert.equal(declared.gender,'未知');assert.deepEqual(declared.ages,[]);assert.equal(declared.description,'');
 const local=managedVoices([{...base,provider:'local',description:'sherpa-onnx · VITS'}],[],[])[0];assert.equal(local.description,'沉稳、磁性、播音');
 const multi=managedVoices([{...base,provider:'local',inferNameMetadata:false}],[],[])[0];assert.equal(multi.gender,'未知');
 const plugin=managedVoices([{...base,provider:'plugin',name:'御姐 温柔'}],[],[])[0];assert.equal(plugin.gender,'女');assert.deepEqual(plugin.ages,['青年']);assert.equal(plugin.description,'温柔');
});

test('neutral descriptors, provider prefixes and bounded labels clean display only; age assignment prefers unused neutral',()=>{
 const imported={id:'custom:neutral',provider:'legacy-tts',name:'微软 云夏 中性少年',voiceId:'arbitrary-id',enabled:true,hidden:false};
 const [v]=managedVoices([imported],[],[]);
 assert.equal(v.name,'云夏');assert.equal(v.gender,'未知');assert.deepEqual(v.ages,['少年']);assert.equal(v.description,'中性');assert.equal(imported.name,'微软 云夏 中性少年');
 const [eng]=managedVoices([{...imported,name:'Microsoft Alex (female young adult)'}],[],[]);
 assert.equal(eng.name,'Alex');assert.equal(eng.gender,'女');assert.deepEqual(eng.ages,['青年']);
 assert.equal(managedVoices([{...imported,name:'温柔小云'}],[],[])[0].name,'温柔小云');
 assert.equal(managedVoices([{...imported,name:'女童 清亮'}],[],[])[0].name,'女童 清亮');
 assert.equal(managedVoices([{...imported,name:'微软 云·夏 中性少年'}],[],[])[0].name,'云·夏');
 const edited=managedVoices([imported],[{id:imported.id,metadataVersion:1,name:'我的 中性少年',gender:'未知',ages:[],description:''}],[])[0];
 assert.equal(edited.name,'我的 中性少年');assert.deepEqual(edited.ages,[]);
 const generic={id:'system:1',provider:'system',name:'Generic',gender:'女',ages:['中年']};
 assert.equal(chooseAssignmentVoice('未知','少年',[generic,v],[]),v.id);
 assert.equal(chooseAssignmentVoice('未知','少年',[generic,v],[v.id]),generic.id);
 assert.equal(chooseAssignmentVoice('女','少年',[generic,v],[]),generic.id);
 assert.equal(chooseAssignmentVoice('未知','',[generic,v],[]),generic.id);
});

test('compound edge tags and explicit separators improve imported names without cutting internal names',()=>{
 const v=(name)=>managedVoices([{id:'custom:x',provider:'legacy-tts',name}],[],[])[0];
 assert.equal(v('男声-林舟').gender,'男');assert.equal(v('男声-林舟').name,'林舟');
 assert.equal(v('微软 林雪女声').gender,'女');assert.equal(v('微软 林雪女声').name,'林雪');
 assert.equal(v('林雪女声').gender,'女');assert.equal(v('林雪女声').name,'林雪女声');
 assert.equal(v('林女性格').gender,'未知');assert.equal(v('林女性格').name,'林女性格');
 const labeled=v('声桥 小艾【男青年】');assert.equal(labeled.name,'小艾');assert.equal(labeled.gender,'男');assert.deepEqual(labeled.ages,['青年']);
});

test('display separator cleanup handles preexisting projections and bounded sunshine labels without changing raw identity',()=>{
 const raw=[
  {id:'custom:sunny',provider:'legacy-tts',name:'云夏 · 阳光',description:'阳光自然',voiceId:'v1',enabled:true},
  {id:'custom:neutral',provider:'legacy-tts',name:'云夏｜',description:'中性',voiceId:'v2',enabled:true},
  {id:'custom:both',provider:'legacy-tts',name:'｜云·夏 · 阳光清朗｜',voiceId:'v3'},
  {id:'custom:plain',provider:'legacy-tts',name:'阳光小云',voiceId:'v4'},
  {id:'custom:internal',provider:'legacy-tts',name:'云｜夏',voiceId:'v5'},
  {id:'custom:all',provider:'legacy-tts',name:'阳光｜',voiceId:'v6'},
  {id:'custom:manual',provider:'legacy-tts',name:'云夏 · 阳光',voiceId:'v7'}
 ];
 const profiles=[{id:'custom:manual',metadataVersion:1,name:'我的 · 阳光｜',gender:'未知',ages:[],description:'用户特点',enabled:true}];
 const before=JSON.stringify(raw),out=managedVoices(raw,profiles,[]);
 assert.deepEqual(out.map(v=>v.name),['云夏','云夏','云·夏','阳光小云','云｜夏','阳光','我的 · 阳光｜']);
 assert.equal(out[0].description,'阳光自然');assert.equal(out[1].description,'中性');
 assert.equal(out[2].description,'阳光、清朗');assert.equal(out[3].description,'');
 assert.equal(out[6].description,'用户特点');assert.deepEqual(out.map(v=>v.id),raw.map(v=>v.id));assert.equal(JSON.stringify(raw),before);
 const repro=managedVoices(out.slice(0,6),[],[]);assert.deepEqual(repro.map(v=>v.name),out.slice(0,6).map(v=>v.name));
});

test('boundary evidence keeps every characteristic, preserves English names and demographic conflicts',()=>{
 const v=(name,other={})=>managedVoices([{id:'custom:x',provider:'legacy-tts',name,...other}],[],[])[0];
 const full=v('云夏 · 温柔 · 沉稳 · 磁性 · 低沉 · 阳光 · 爽朗 · 洪亮');
 assert.equal(full.name,'云夏');
 assert.deepEqual(full.description.split('、'),['温柔','沉稳','磁性','低沉','阳光','爽朗','洪亮']);
 assert.equal(v('云夏-温柔').name,'云夏');assert.equal(v('云夏-温柔').description,'温柔');
 assert.equal(v('云夏〔阳光〕').name,'云夏');assert.equal(v('云夏〔阳光〕').description,'阳光');
 assert.equal(v('云夏 · 爽朗').name,'云夏');assert.equal(v('云夏 · 爽朗').description,'爽朗');
 assert.equal(v('Sunny Lee').name,'Sunny Lee');assert.equal(v('Sunny Lee').description,'');
 assert.equal(v('Sunny Lee · Sunny').name,'Sunny Lee');assert.equal(v('Sunny Lee · Sunny').description,'阳光');
 assert.equal(v('Sunny Lee (gentle)').name,'Sunny Lee');assert.equal(v('Sunny Lee (gentle)').description,'温柔');
 assert.equal(v('Alex · Sunny Gentle').name,'Alex');assert.equal(v('Alex · Sunny Gentle').description,'温柔、阳光');
 assert.equal(v('Jean-Luc').name,'Jean-Luc');assert.equal(v('Jean-Luc').description,'');
 assert.equal(v('张清亮').name,'张清亮');assert.equal(v('张清亮').description,'');
 const conflict=v('云夏 · 男青年 · 女童 · 阳光');
 assert.equal(conflict.name,'云夏 · 男青年 · 女童 · 阳光');assert.equal(conflict.gender,'未知');assert.deepEqual(conflict.ages,[]);assert.equal(conflict.description,'阳光');
 const explicit=v('云夏 · 阳光',{description:'既有资料'});
 assert.equal(explicit.name,'云夏 · 阳光');assert.equal(explicit.description,'既有资料');
});

test('common descriptor vocabulary covers complete role names without inventing a personal name',()=>{
 const v=(name,patch={})=>managedVoices([{id:'custom:synthetic',provider:'legacy-tts',name,...patch}],[],[])[0];
 const cases=[
 ['浑厚中年','浑厚中年','未知',['中年'],'浑厚'],
 ['苍老长者','苍老长者','未知',['老年'],'苍老'],
 ['云浩｜成熟','云浩','未知',[],'成熟'],
 ['晓双｜童真','晓双','未知',[],'童真'],
 ['男声-少年','男声-少年','男',['少年'],''],
 ['通用旁白','通用旁白','未知',[],'通用旁白'],
 ['中年主母','中年主母','女',['中年'],'中年'],
 ['女声-少女','女声-少女','女',['少年'],''],
 ['少女','少女','女',['少年'],''],
 ['云枫','云枫','未知',[],''],
 ['阳光小云','阳光小云','未知',[],''],
 ['张清亮','张清亮','未知',[],''],
 ['成熟男士','成熟男士','男',[],'成熟'],
 ['磁性大叔','磁性大叔','男',['中年'],'磁性'],
 ['书馆先生','书馆先生','未知',[],''],
 ['播音女声[会员]','播音女声[会员]','女',[],'播音']
 ];
 for(const [raw,name,gender,ages,description] of cases){const result=v(raw);assert.deepEqual([result.name,result.gender,result.ages,result.description],[name,gender,ages,description],raw);}
});

test('reviewed catalogue identifiers retain every voice and display exact trusted short names only',()=>{
 const source=readFileSync(new URL('../entry/src/main/ets/service/VoiceMetadata.ts',import.meta.url),'utf8').replace(/^import[^;]+;/gm,'').replace(/^export /gm,'');
 const preset=vm.runInNewContext(stripTypeScriptTypes(source)+';voiceMetadata',{voiceFieldMissing});
 const fixtures=[
 ['celia:cl_14','艺柠','艺柠'],['celia:cl_16','艺萱','艺萱'],['celia:cl_24','艺欢','艺欢'],['celia:cl_32','星芒','星芒'],
 ['celia:cl_100','可爱璇子','璇子'],['celia:cl_101','理性阿源','阿源'],['celia:cl_102','谦谦子轩','子轩'],['celia:cl_103','大气小玉','小玉'],['celia:cl_104','文静阿言','阿言'],['celia:cl_105','活泼小桃','小桃'],['celia:cl_106','邻家阿琪','阿琪'],['celia:cl_107','理性慧慧','慧慧'],['celia:cl_108','天真小欣','小欣'],['celia:cl_110','子津','子津'],['celia:cl_111','子阳','子阳'],
 ['hw:sg','书馆先生','书馆先生'],['hw:by_f','播音女声[会员]','播音女声[会员]'],['hw:by_m','播音男声[会员]','播音男声[会员]'],['hw:csm','成熟男士','成熟男士'],['hw:cxd','磁性大叔','磁性大叔'],['hw:wrn','温柔男生','温柔男生'],['hw:ygsn','阳光少年','阳光少年'],['hw:zxn','知性女士','知性女士'],['hw:zxyj','率性御姐','率性御姐'],['hw:qcsn','清纯少女','清纯少女'],['hw:ygns','阳光女生','阳光女生'],['hw:rmzt','软萌正太','软萌正太'],['hw:kena','可爱男童','可爱男童'],['hw:kent','可爱女童','可爱女童'],
 ['edge:e_xx2','晓晓2 · 温柔叙事','晓晓2'],['edge:e_xx','晓晓 · 明亮','晓晓'],['edge:e_xc','晓辰 · 诵读','晓辰'],['edge:e_xy','晓伊 · 治愈','晓伊'],['edge:e_xh','晓涵 · 亲和','晓涵'],['edge:e_you','晓悠 · 故事','晓悠'],['edge:e_yx','云希 · 温润','云希'],['edge:e_yxia','云夏 · 阳光','云夏'],['edge:e_yh','云涵 · 低语','云涵'],['edge:e_yf','云帆 · 旁白','云帆'],['edge:e_mai_bo','MAI · 波','MAI · 波'],['edge:e_mai_mei','MAI · 梅','MAI · 梅'],['edge:e_mai_lan','MAI · 岚','MAI · 岚'],['edge:e_mai_wei','MAI · 卫','MAI · 卫'],['edge:e_mai_bo_f','MAI · 波（快）','MAI · 波（快）'],['edge:e_mai_mei_f','MAI · 梅（快）','MAI · 梅（快）']
 ];
 const make=(voiceId,name,pluginId='io.shengqiao.tts')=>({id:pluginId+':'+voiceId,pluginId,voiceId,provider:'plugin',name,gender:'未知',ages:[],description:'',enabled:true});
 const raw=fixtures.map(([id,name])=>make(id,name));
 const enriched=raw.map(x=>preset({...x})),out=managedVoices(enriched,[],[]);
 assert.equal(out.length,45);assert.deepEqual(out.map(x=>x.id),raw.map(x=>x.id));
 const staleProfiles=raw.map(voice=>({id:voice.id,name:voice.name,metadataVersion:1,enabled:true}));
 assert.deepEqual(managedVoices(enriched,staleProfiles,[]).map(v=>v.name),fixtures.map(v=>v[2]));
 for(let i=0;i<out.length;i++){assert.equal(out[i].name,fixtures[i][2],fixtures[i][1]);assert.notEqual(out[i].gender,'未知');assert.ok(out[i].ages.length);assert.ok(out[i].description);assert.equal(raw[i].name,fixtures[i][1]);}
 const other=managedVoices([preset(make('celia:cl_100','可爱璇子','unrelated.plugin'))],[],[])[0];assert.equal(other.name,'可爱璇子');assert.equal(other.gender,'未知');
 const renamed=managedVoices([preset(make('celia:cl_100','可爱小云'))],[],[])[0];assert.equal(renamed.name,'可爱小云');
 const manual=managedVoices([enriched[4]],[{id:enriched[4].id,metadataVersion:1,name:'自定义璇子',gender:'未知',ages:[],description:'私人特点'}],[])[0];assert.equal(manual.name,'自定义璇子');assert.equal(manual.description,'私人特点');
 const explicit=preset({...make('edge:e_xx','晓晓 · 明亮'),description:'明确资料',metadataDeclared:['description']});
 const protectedName=managedVoices([explicit],[],[])[0];assert.equal(protectedName.name,'晓晓');assert.equal(protectedName.description,'明确资料');
});

test('copied catalogue labels and pictured descriptor-only titles update while explicit renames stay exact',()=>{
 const fixtures=[
  ['百度翻译·中文','百度翻译·中文','', '百度'],['云浩丨成熟','云浩','成熟','自定义'],
  ['晓双 | 童真','晓双','童真','自定义'],['男声-沉稳播音（旁白）','男声-沉稳播音（旁白）','沉稳、播音、旁白','自定义'],
  ['男声-浑厚中年','男声-浑厚中年','浑厚','自定义'],['男声-清亮青年','男声-清亮青年','清亮','自定义'],
  ['男声-苍老长者','男声-苍老长者','苍老','自定义'],['女声-通用旁白','女声-通用旁白','通用旁白','自定义'],
  ['女声-温柔','女声-温柔','温柔','自定义'],['女声-中年主母','女声-中年主母','中年','自定义']
 ];
 for(const [raw,title,description,source] of fixtures){
  const voice={id:'custom:example',name:raw,provider:'legacy-tts',group:'自定义',voiceId:'legacy'};
  const saved={id:voice.id,name:raw,metadataVersion:1,description:'',speed:1.3,enabled:false};
  const [item]=managedVoices([voice],[saved],[voice.id]);
  assert.deepEqual([item.name,item.description,item.group,item.id,item.speed,item.enabled],[title,description,source,voice.id,1.3,false],raw);
  assert.equal(managedVoices([voice],[{...saved,nameEdited:true}],[])[0].name,raw);
  assert.equal(managedVoices([voice],[{...saved,name:'我的自定义名'}],[])[0].name,'我的自定义名');
  assert.equal(voice.name,raw);
 }
});

test('middle-aged and elderly descriptors populate available traits without renaming descriptive preset labels',()=>{
 for(const [name,age,trait] of [
  ['中年男声','中年','中年'],['老年声线','老年','老年'],['苍老长者','老年','苍老'],
  ['浑厚中年','中年','浑厚'],['老年某某','老年','老年'],['某某中年','中年','中年']
 ]){
  const raw={id:'custom:example',provider:'legacy-tts',name};
  const [voice]=managedVoices([raw],[],[]);
  assert.deepEqual([voice.name,voice.ages,voice.description],[name,[age],trait]);
 }
});

test('source names recognize explicit brands without a network lookup or a guessed person-name provider',()=>{
 for(const [label,file,source] of [
  ['小艺音色.json',true,'小艺'],['华为TTS.json',true,'华为'],['Edge-TTS.json',true,'微软'],
  ['百度翻译·中文',false,'百度'],['朗读配置合集百度翻译版2.json',true,'百度'],['Microsoft · 晓晓',false,'微软'],
  ['小艺和华为音色.json',true,''],['Edgecraft',false,''],['云夏',false,'']
 ]) assert.equal(identifiedVoiceSource(label,file),source,label);
 const [voice]=managedVoices([{id:'custom:example',name:'未知样例',provider:'legacy-tts',group:'华为',endpoint:'https://fixture.invalid/tts'}],[],[]);
 assert.equal(voice.group,'华为');
 assert.equal(voice.endpoint,'https://fixture.invalid/tts');
});
