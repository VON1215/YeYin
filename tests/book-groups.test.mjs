import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {BOOK_GROUPS_SETTING,GROUP_FOLDER_BOOK_PREFIX,GROUP_FOLDER_URI_PREFIX,GROUP_NAME_MAX,assignToGroup,bookGroupId,checkGroupName,createBookGroup,groupBookIds,groupFolderBookId,groupFolderDeleteCopy,groupFolderIdFromBookId,groupFolderIdFromUri,groupFolderUri,groupedBookIds,isGroupFolderUri,moveGroupCopy,nextGroupId,normalizeGroupName,parseBookGroups,pruneBookGroups,removeFromGroups,removeGroupFolders,renameGroupFolder,serializeBookGroups} from '../entry/src/main/ets/service/BookGroups.ts';

const g=(id,name,bookIds)=>({id,name,bookIds});

test('folder names trim/collapse whitespace, support 1..20 code points and reject empty or duplicate names',()=>{
  assert.equal(GROUP_NAME_MAX,20);
  assert.equal(BOOK_GROUPS_SETTING,'bookGroups');
  assert.equal(normalizeGroupName('  我  的\t分组\u200b '),'我 的 分组');
  const empty=checkGroupName(' \n\t\u200b ',[]);
  assert.equal(empty.valid,false); assert.equal(empty.error,'请输入文件夹名称');
  const ok=checkGroupName('  夜读  ',[]);
  assert.equal(ok.valid,true); assert.equal(ok.name,'夜读'); assert.equal(ok.error,'');
  assert.equal(checkGroupName('😀'.repeat(20),[]).valid,true);
  assert.equal(checkGroupName('😀'.repeat(21),[]).valid,false);
  assert.equal(checkGroupName('😀'.repeat(21),[]).error,'文件夹名称须为 1～20 个字符');
  const groups=[g('g1','夜读',['a']),g('g2','Science',['b'])];
  assert.equal(checkGroupName('夜读',groups).valid,false);
  assert.equal(checkGroupName('夜读',groups).error,'已存在同名文件夹');
  assert.equal(checkGroupName(' 夜读 ',groups).error,'已存在同名文件夹');
  assert.equal(checkGroupName('夜  读',groups).valid,true,'internal spacing stays significant after normalization');
  assert.equal(checkGroupName('science',groups).valid,false);
  assert.equal(checkGroupName('Science',groups,'g2').valid,true);
  assert.equal(checkGroupName('新组',groups).valid,true);
});

test('parseBookGroups tolerates corrupt persistence and enforces uniqueness and bounds',()=>{
  assert.deepEqual(parseBookGroups(''),[]);
  assert.deepEqual(parseBookGroups('not json'),[]);
  assert.deepEqual(parseBookGroups('{}'),[]);
  assert.deepEqual(parseBookGroups('null'),[]);
  assert.deepEqual(parseBookGroups('[null, 1, "x", {}, {"id":"g1","name":"","bookIds":["a"]}, {"id":"g2","name":"  ","bookIds":["a"]}]'),[]);
  const parsed=parseBookGroups(JSON.stringify([
    {id:' g1 ',name:' 夜读 ',bookIds:['a','a','',' b ','c']},
    {id:'G1',name:'duplicate id',bookIds:['x']},
    {id:'g2',name:'夜读',bookIds:['d']},
    {id:'g3',name:'科学',bookIds:['b','c','e']},
    {id:'g4',name:'空组',bookIds:[]},
    {id:'g5',name:'x'.repeat(21),bookIds:['z']}
  ]));
  assert.deepEqual(parsed,[{id:'g1',name:'夜读',bookIds:['a','b','c']},{id:'g3',name:'科学',bookIds:['e']}]);
  assert.deepEqual(parseBookGroups(JSON.stringify('x')),[]);
  const huge=Array.from({length:60},(_,i)=>({id:'g'+i,name:'组'+i,bookIds:['b'+i]}));
  assert.equal(parseBookGroups(JSON.stringify(huge)).length<=50,true);
  assert.equal(parseBookGroups(JSON.stringify(huge)).length,50);
});

test('nextGroupId continues numbering and avoids collisions with custom ids',()=>{
  assert.equal(nextGroupId([]),'g1');
  assert.equal(nextGroupId([g('g1','a',['x'])]),'g2');
  assert.equal(nextGroupId([g('g1','a',['x']),g('g7','b',['y'])]),'g8');
  assert.equal(nextGroupId([g('custom','a',['x']),g('g2','b',['y'])]),'g3');
  assert.equal(nextGroupId([g('g1','a',['x']),g('g2','b',['y']),g('g3','c',['z'])]),'g4');
});

test('createBookGroup creates a new group, keeps membership exclusive and drops emptied groups',()=>{
  const groups=[g('g1','夜读',['a','b']),g('g2','科学',['c'])];
  const next=createBookGroup(groups,' 新  组 ','b');
  assert.equal(next.length,3);
  assert.equal(next[0].id,'g1'); assert.deepEqual(next[0].bookIds,['a']);
  assert.equal(next[2].name,'新 组'); assert.deepEqual(next[2].bookIds,['b']); assert.equal(next[2].id,'g3');
  assert.equal(bookGroupId(next,'b'),'g3'); assert.equal(bookGroupId(next,'a'),'g1'); assert.equal(bookGroupId(next,'absent'),'');
  assert.deepEqual(groups,[g('g1','夜读',['a','b']),g('g2','科学',['c'])],'input groups must not be mutated');
  const movedAll=createBookGroup(groups,'全选',['a','b','c']);
  assert.deepEqual(movedAll.map((item)=>item.id),['g3']);
  assert.deepEqual(movedAll[0].bookIds,['a','b','c']);
  const single=createBookGroup([g('g1','夜读',['a'])],'新组',['a']);
  assert.equal(single.length,1); assert.equal(single[0].id,'g2');
  assert.deepEqual(createBookGroup(groups,'夜读',['a']),groups,'duplicate name leaves groups untouched');
  assert.deepEqual(createBookGroup(groups,'',['a']),groups);
  assert.deepEqual(createBookGroup(groups,'新组',[]),groups);
  assert.deepEqual(createBookGroup(groups,'新组',['a','a',' ']),[g('g1','夜读',['b']),g('g2','科学',['c']),g('g3','新组',['a'])]);
});

test('assignToGroup moves books exclusively and tolerates missing targets or empty selections',()=>{
  const groups=[g('g1','夜读',['a','b']),g('g2','科学',['c'])];
  const next=assignToGroup(groups,'g2',['a','c','a']);
  assert.deepEqual(next,[g('g1','夜读',['b']),g('g2','科学',['c','a'])]);
  const next2=assignToGroup(groups,'g1',['c']);
  assert.deepEqual(next2,[g('g1','夜读',['a','b','c'])],'emptied source group is removed');
  assert.deepEqual(assignToGroup(groups,'nope',['a']),groups);
  assert.deepEqual(assignToGroup(groups,'g2',[]),groups);
  assert.deepEqual(groups,[g('g1','夜读',['a','b']),g('g2','科学',['c'])],'input groups must not be mutated');
  assert.equal(bookGroupId(next,'a'),'g2');
  assert.deepEqual(groupBookIds(next,'g2'),['c','a']);
  assert.deepEqual(groupBookIds(next,'missing'),[]);
});

test('removeFromGroups cleans membership, empty groups and round-trips through persistence',()=>{
  const groups=[g('g1','夜读',['a','b']),g('g2','科学',['c'])];
  const next=removeFromGroups(groups,['a','b']);
  assert.deepEqual(next,[g('g2','科学',['c'])]);
  assert.deepEqual(removeFromGroups(groups,['c']),[g('g1','夜读',['a','b'])]);
  assert.deepEqual(removeFromGroups(groups,[]),groups);
  assert.deepEqual(removeFromGroups(groups,['absent']),groups);
  assert.deepEqual(groups,[g('g1','夜读',['a','b']),g('g2','科学',['c'])]);
  const serialized=serializeBookGroups([g('g1',' 夜读 ',['a','a','']),g('g2','夜读',['b']),g('g3','科学',['c'])]);
  assert.equal(serialized,'[{"id":"g1","name":"夜读","bookIds":["a"]},{"id":"g3","name":"科学","bookIds":["c"]}]');
  assert.deepEqual(parseBookGroups(serialized),[g('g1','夜读',['a']),g('g3','科学',['c'])]);
  assert.equal(serializeBookGroups(parseBookGroups(serialized)),serialized);
  assert.equal(serializeBookGroups([]),'[]');
});

test('pure group module stays self-contained for Node import',()=>{
  const source=readFileSync(new URL('../entry/src/main/ets/service/BookGroups.ts',import.meta.url),'utf8');
  assert.ok(!/@kit\.|from ['"]\.\.?\//.test(source));
});

test('virtual folder ids use explicit prefixes so they never collide with real folders or books',()=>{
  assert.equal(GROUP_FOLDER_BOOK_PREFIX,'folder:group:');
  assert.equal(GROUP_FOLDER_URI_PREFIX,'group:');
  assert.equal(groupFolderBookId('g2'),'folder:group:g2');
  assert.equal(groupFolderUri('g2'),'group:g2');
  assert.equal(groupFolderIdFromBookId('folder:group:g2'),'g2');
  assert.equal(groupFolderIdFromBookId('folder:file:///storage/Books'),'');
  assert.equal(groupFolderIdFromBookId('book-1'),'');
  assert.equal(groupFolderIdFromUri('group:g2'),'g2');
  assert.equal(groupFolderIdFromUri('file:///storage/Books'),'');
  assert.equal(groupFolderIdFromUri('group:'),'');
  assert.equal(isGroupFolderUri('group:legacy'),true);
  assert.equal(isGroupFolderUri('file:///storage/Books'),false);
  const virtual=groupFolderBookId(' custom ');
  assert.equal(groupFolderIdFromBookId(virtual),' custom ');
});

test('groupedBookIds deduplicates legacy membership in first-seen order without mutating input',()=>{
  const groups=[g('g1','夜读',['a','b','a']),g('g2','科学',['b','c']),g('g3','空',[])];
  assert.deepEqual(groupedBookIds(groups),['a','b','c']);
  assert.deepEqual(groupedBookIds([]),[]);
  assert.deepEqual(groups,[g('g1','夜读',['a','b','a']),g('g2','科学',['b','c']),g('g3','空',[])]);
});

test('pruneBookGroups drops deleted books and empty folders while preserving legacy records and exclusivity',()=>{
  const groups=[g('g1','夜读',['a','b']),g('g2','科学',['b','c']),g('g3','空后的旧组',['gone'])];
  assert.deepEqual(pruneBookGroups(groups,['a','b','c']),[g('g1','夜读',['a','b']),g('g2','科学',['c'])]);
  assert.deepEqual(pruneBookGroups(groups,['a','c']),[g('g1','夜读',['a']),g('g2','科学',['c'])]);
  assert.deepEqual(pruneBookGroups(groups,['a']),[g('g1','夜读',['a'])]);
  assert.deepEqual(pruneBookGroups(groups,['gone']),[g('g3','空后的旧组',['gone'])]);
  assert.deepEqual(pruneBookGroups(groups,['x']),[]);
  assert.deepEqual(pruneBookGroups(groups,[]),[]);
  assert.deepEqual(groups,[g('g1','夜读',['a','b']),g('g2','科学',['b','c']),g('g3','空后的旧组',['gone'])]);
  // An untouched legacy record (old JSON, no new fields) is still a valid book folder.
  const legacy=parseBookGroups('[{"id":"g7","name":"旧分组","bookIds":["a","missing"]}]');
  assert.deepEqual(legacy,[g('g7','旧分组',['a','missing'])]);
  assert.deepEqual(pruneBookGroups(legacy,['a']),[g('g7','旧分组',['a'])]);
});

test('removeGroupFolders dissolves folders only: member books are simply unassigned and never returned as deleted',()=>{
  const groups=[g('g1','夜读',['a','b']),g('g2','科学',['c']),g('g3','旅行',['d'])];
  assert.deepEqual(removeGroupFolders(groups,['g1','g3']),[g('g2','科学',['c'])]);
  assert.deepEqual(removeGroupFolders(groups,['missing']),groups);
  assert.deepEqual(removeGroupFolders(groups,[]),groups);
  assert.deepEqual(removeGroupFolders(groups,['g1','g2','g3']),[]);
  assert.deepEqual(groups,[g('g1','夜读',['a','b']),g('g2','科学',['c']),g('g3','旅行',['d'])]);
  assert.deepEqual(removeFromGroups(groups,['a','b','c','d']),[]);
  assert.deepEqual(removeFromGroups(groups,['a']),[g('g1','夜读',['b']),g('g2','科学',['c']),g('g3','旅行',['d'])]);
});

test('renameGroupFolder validates against other folder names and leaves groups untouched on failure',()=>{
  const groups=[g('g1','夜读',['a']),g('g2','科学',['b'])];
  assert.deepEqual(renameGroupFolder(groups,'g1','  新 名字 '),[g('g1','新 名字',['a']),g('g2','科学',['b'])]);
  assert.deepEqual(renameGroupFolder(groups,'g1','夜读'),groups);
  assert.deepEqual(renameGroupFolder(groups,'g1','科学'),groups);
  assert.deepEqual(renameGroupFolder(groups,'g1',''),groups);
  assert.deepEqual(renameGroupFolder(groups,'g1','😀'.repeat(21)),groups);
  assert.deepEqual(renameGroupFolder(groups,'missing','新名字'),groups);
  assert.deepEqual(renameGroupFolder(groups,'g2','science'),[g('g1','夜读',['a']),g('g2','science',['b'])]);
  assert.deepEqual(groups,[g('g1','夜读',['a']),g('g2','科学',['b'])]);
});

test('folder copy and move copy explain non-destructive dissolve and skip folders',()=>{
  const single=groupFolderDeleteCopy(1);
  assert.equal(single.title,'解散文件夹？');
  assert.equal(single.confirm,'解散文件夹');
  assert.ok(single.message.includes('书会回到书架'));
  assert.ok(single.message.includes('原文件、阅读进度、书签和笔记均保留'));
  assert.equal(groupFolderDeleteCopy(3).title,'解散选中的 3 个文件夹？');
  assert.equal(groupFolderDeleteCopy(0).title,'解散文件夹？');
  assert.deepEqual(moveGroupCopy(3,0),{title:'移动图书到文件夹…',hint:'已选 3 本图书'});
  assert.deepEqual(moveGroupCopy(3,2),{title:'移动图书到文件夹…',hint:'已选 3 本图书 · 文件夹不参与移动，将跳过 2 个'});
  assert.deepEqual(moveGroupCopy(0,0),{title:'移动图书到文件夹…',hint:'请选择要移动的图书'});
  assert.deepEqual(moveGroupCopy(0,1),{title:'移动图书到文件夹…',hint:'请选择要移动的图书 · 文件夹不参与移动，将跳过 1 个'});
});
