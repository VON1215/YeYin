// Offline, high-precision current-page entity suggestions. Deliberately no
// arbitrary frequency n-grams, quoted dialogue or guessed object substring.
const GENERIC_ROLES: string[] = ['正文','默认','默认角色','旁白','未知','未知角色','其他','其它','路人','角色','读者','作者'];
const GENERIC_TERMS: string[] = ['一个','一种','一些','一样','一下','一直','一起','一会','一切','现在','时候','时间','事情','东西','什么','怎么','怎样','为什么','这里','那里','这样','那样','这个','那个','这些','那些','自己','大家','有人','已经','还是','只是','不是','没有','因为','所以','然后','但是','其实','可能','应该','突然','似乎','仿佛','觉得','知道','感觉','终于','继续','开始','起来','出来','进去','回去','回来','看到','听到','想到','说道','问道','回答','点头','摇头','微笑','笑容','目光','声音','片刻','不知','不过','果然','当然','真的','一定','如何','可以','不能','需要','如果','发现','周末','周边','周圍','周围','陈旧','陈述','陈列','張開','张开','张望','张贴','王国','王國','王宫','王冠','方才','方位','方形','方向','江边','江水','马路','马上','安静','安穩','安稳','安心','明天','明白','明亮','高兴','高興','高山','高楼','高聲','常常','常见','小心','小声','小聲','老实','老是','老师','老家','不要','着急','匆忙','奔跑','前进'];
// Small authored noun vocabulary, not an alleged POS database. CC-CEDICT
// contains definitions but no reliable universal part-of-speech tags.
const CONCRETE_NOUNS: string[] = [
  '火车站','火車站','博物馆','博物館','图书馆','圖書館','实验室','實驗室','书店','書店','医院','醫院','学校','學校','码头','碼頭','车站','車站','公园','公園','广场','廣場','街道','小巷','市集','茶馆','茶館','饭馆','飯館','客栈','客棧','书房','書房','教室','档案室','檔案室',
  '钥匙','鑰匙','信封','地图','地圖','怀表','懷錶','手表','手錶','手电筒','手電筒','木盒','铁盒','鐵盒','皮箱','书箱','書箱','书包','書包','雨伞','雨傘','灯笼','燈籠','台灯','檯燈','油灯','油燈','蜡烛','蠟燭','蜡封','蠟封','匕首','长剑','長劍','短刀','宝剑','寶劍','折扇','玉佩','玉簪','银针','銀針','铜钱','銅錢','金币','金幣','戒指','项链','項鏈','手镯','手鐲','药瓶','藥瓶','香囊','瓷瓶','杯子','茶壶','茶壺','水壶','水壺','桌子','椅子','柜子','櫃子','镜子','鏡子','窗户','窗戶','笔记本','筆記本','日记本','日記本','信纸','信紙','书信','書信','照片','画卷','畫卷','画像','笔记','筆記','报纸','報紙','报刊','報刊','铅笔','鉛筆','钢笔','鋼筆','墨水','毛笔','毛筆','书签','書籤','印章','证件','證件','车票','車票','手机','手機','电脑','電腦','耳机','耳機','相机','相機','行李箱','手提箱','背包','钱包','錢包','护身符','護身符','玉石','水晶','玛瑙','瑪瑙','翡翠','罗盘','羅盤','指南针','指南針','望远镜','望遠鏡','帐篷','帳篷','自行车','自行車','火车','火車','汽车','汽車','轮船','輪船','飞机','飛機','马车','馬車','骆驼','駱駝','狐狸','蝴蝶','鸽子','鴿子','雪豹','松鼠'
];
const TEMPORAL_NOUNS: string[] = ['清晨','黄昏','黃昏','黎明','深夜'];
const OBJECT_MODIFIERS: string[] = ['铜','銅','银','銀','旧','舊','青铜','青銅','白玉','黑铁','黑鐵','银色','銀色','金色','木制','木製','紫檀','琉璃','红色','紅色','蓝色','藍色'];
const SURNAMES: string = '赵钱孙李周吴郑王冯陈褚卫蒋沈韩杨朱秦尤许何吕施张孔曹严华金魏陶姜谢邹喻柏水窦章云苏潘葛奚范彭郎鲁韦昌马苗凤花方俞任袁柳鲍史唐费廉岑薛雷贺倪汤滕殷罗毕郝安常乐傅皮卞齐康伍余元卜顾孟平黄穆萧尹姚邵汪毛狄米贝明臧计伏成戴谈宋茅庞熊纪舒屈项祝董梁杜阮蓝闵席季麻强贾路娄危江童颜郭梅盛林刁钟徐邱骆高夏蔡田樊胡凌霍虞万支柯管卢莫房裘缪解应宗丁宣邓郁单杭洪包诸左石崔吉龚程邢裴陆荣翁荀羊惠甄曲封芮储靳汲邴糜松井段富巫乌焦巴弓牧隗山谷车侯宓蓬全郗班仰秋仲伊宫宁仇栾甘厉戎祖武符刘景詹束龙叶幸司韶黎乔苍双闻莘党翟谭贡劳逄姬申扶堵冉宰郦雍郤璩桑桂濮牛寿通边扈燕冀浦尚农温别庄晏柴瞿阎连习艾鱼容向古易慎廖庾终暨居衡步耿满弘匡国文寇广禄阙东欧利师巩聂晁勾敖融冷辛阚那简饶空曾毋沙乜养鞠须丰巢关蒯相查后荆红游竺权逯盖益桓公';
class SuggestionCandidate { term: string = ''; score: number = 0; first: number = 0; }
function generic(value: string): boolean {
  return GENERIC_ROLES.includes(value)||GENERIC_TERMS.includes(value)||/^(?:第[零〇一二三四五六七八九十百千万两\d]+[章节節回卷]|[一二三四五六七八九十百千万两]+)$/.test(value);
}
function likelyName(value: string): boolean {
  if (!/^[\u3400-\u9fff]{2,4}$/.test(value)||generic(value)||value[0]===value[1]||
      /[的了是在和与與把被让讓给給着著过過又也都很就才只而或但还還这這那她他它们們我你您]/.test(value)||
      /(?:说道|說道|问道|問道|走进|走進|来到|來到|看向|拿起|微笑|开心|開心|高興|高兴|快点|快點)/.test(value)) { return false; }
  if (/^(?:阿|小|老)[\u3400-\u9fff]$/.test(value)) { return SURNAMES.includes(value[1]); }
  if (/^(?:欧阳|歐陽|司马|司馬|上官|诸葛|諸葛|东方|東方|皇甫|司徒|慕容|独孤|獨孤|南宫|南宮)[\u3400-\u9fff]{1,2}$/.test(value)) { return true; }
  return SURNAMES.includes(value[0]);
}
function knownRoleName(value: string): boolean {
  if (generic(value)||value.length>18||/^(?:我|你|他|她|它|我们|我們|你们|你們|他们|他們|她们|她們|它们|它們|这个|這個|那个|那個|不要|别|別)/.test(value)) { return false; }
  if (/^(?:[A-Z][A-Za-z'’.-]*(?: [A-Z][A-Za-z'’.-]*){0,2})$/.test(value)) { return !/^(?:Narrator|Unknown|Default|Other|Someone|Everybody|Nobody|Please|Go Away|Come Here)$/i.test(value); }
  if (!/^[\u3400-\u9fff·]{1,8}$/.test(value)||/[的了把被让讓给給着著过過又也都很就才只而或但还還这這那们們]/.test(value)||
      /(?:说道|說道|问道|問道|走进|走進|来到|來到|看向|拿起|微笑|奔跑|着急|著急|继续|繼續|前进|前進|跑步|走路|跳舞|飞翔|飛翔|睡觉|睡覺|读书|讀書|看书|看書|吃饭|吃飯|喝水|说话|說話|唱歌|开门|開門|关门|關門|转身|轉身|挥手|揮手|抬手|觉得|覺得|知道|开始|開始|过去|過去)/.test(value)) { return false; }
  return value.length>1||!/[我你他她它的了是]/.test(value);
}
function plausiblePlace(value: string): boolean {
  return /^[\u3400-\u9fff]{2,12}$/.test(value)&&!generic(value)&&!/^(?:一|两|兩|几|幾|某|每|各)/.test(value)&&
    !/[的了是在和与與把被让讓给給着著过過又也都很就才只而或但还還这這那她他它们們我你您]/.test(value)&&
    !/(?:走进|走進|来到|來到|抵达|抵達|看见|看見|看到|想起|想要|喜欢|喜歡|奔跑|回到|穿过|穿過|路过|路過|身边|身邊|屋里|屋裡|心里|心裡|里面|裡面|外面|前面|后面|後面|旁边|旁邊|听见|聽見|打开|打開|拿起|走向)/.test(value);
}
export function searchSuggestionTerms(roleNames: string[], pageText: string, limit: number = 10): string[] {
  const maximum=Number.isFinite(limit)?Math.min(20,Math.max(0,Math.floor(limit))):10;
  if(!maximum){return [];}
  const source=(pageText||'').substring(0,16000);
  const candidates=new Map<string,SuggestionCandidate>();
  const add=(raw:string,score:number):void=>{
    const term=raw.trim();if(!term||term.length>18||generic(term)){return;}
    const first=source.indexOf(term);if(first<0){return;}
    const old=candidates.get(term);
    if(old){old.score=Math.max(old.score,score);return;}
    if(candidates.size>=512){return;}
    const candidate=new SuggestionCandidate();candidate.term=term;candidate.score=score;candidate.first=first;candidates.set(term,candidate);
  };
  for(const name of roleNames.slice(0,200)){const term=(name||'').trim();if(knownRoleName(term)){add(term,120);}}
  const titles=/《([^》\r\n]{2,18})》/g;let match=titles.exec(source);
  while(match){add(match[1],108);match=titles.exec(source);}
  // A plausible surname alone is never sufficient: require a bounded subject
  // position followed by an actual speech/action/conjunction cue.
  const names=/(?:^|[，。！？；：、\n“”「」『』,!?;:和与與同])([\u3400-\u9fff]{2,4}?)(?=(?:轻声|輕聲|低声|低聲|笑着|笑著|皱眉|皺眉|点头|點頭|摇头|搖頭|抬头|抬頭|回头|回頭|接着|接著)?(?:说道|說道|问道|問道|回答|答道|开口|開口|说|說|问|問|把|拿起|取出|走进|走進|来到|來到|走到|走向|站在|坐在|看向|望向|和|与|與|同))/g;
  match=names.exec(source);while(match){if(likelyName(match[1])){add(match[1],94);}match=names.exec(source);}
  // Strong directional cue plus explicit place suffix and a complete
  // boundary. No suffix guess from arbitrary inside-sentence fragments.
  const places=/(?:前往|抵达|抵達|来到|來到|返回|离开|離開|走进|走進|走出|赶往|趕往|路过|路過|经过|經過|住在|位于|位於|从|從|到|在|去)(?:了)?([\u3400-\u9fff]{1,10}(?:火车站|火車站|博物馆|博物館|图书馆|圖書館|书店|書店|医院|醫院|学校|學校|码头|碼頭|车站|車站|公园|公園|广场|廣場|街道|小巷|市|镇|鎮|村|城|州|县|縣|山|河|湖|岛|島|湾|灣|港|路|街|巷|桥|橋|站|店|院|馆|館|寺|宫|宮|谷))(?=$|[，。！？；：、\n,!?;:]|(?:里|裡|内|內|外|旁|附近|时|時|后|後|之后|之後|以前|以后|以後|入口|门口|門口))/g;
  match=places.exec(source);while(match){if(plausiblePlace(match[1])){add(match[1],90);}match=places.exec(source);}
  for(const noun of CONCRETE_NOUNS){if(source.includes(noun)){add(noun,70);}}
  // Temporal nouns are valid but generic; only useful when recurrent.
  for(const noun of TEMPORAL_NOUNS){
    const first=source.indexOf(noun);if(first>=0&&source.indexOf(noun,first+noun.length)>=0){add(noun,60);}
  }
  // Only known materials/colors attached to an already recognized noun and
  // actually present in the selection; no arbitrary classifier tail.
  for(const noun of CONCRETE_NOUNS){
    if(!source.includes(noun)){continue;}
    for(const modifier of OBJECT_MODIFIERS){const full=modifier+noun;if(source.includes(full)){add(full,85);}}
  }
  const ranked:SuggestionCandidate[]=[];candidates.forEach((candidate:SuggestionCandidate)=>ranked.push(candidate));
  ranked.sort((a:SuggestionCandidate,b:SuggestionCandidate):number=>b.score-a.score||b.term.length-a.term.length||a.first-b.first||
    (a.term<b.term?-1:a.term>b.term?1:0));
  const result:string[]=[];
  for(const candidate of ranked){
    // Strong entities win over their nested common nouns; do not put both
    // "松月湖公园" and "公园" or "青铜钥匙" and "钥匙" in a short list.
    if(result.some((term:string):boolean=>term.includes(candidate.term)||candidate.term.includes(term))){continue;}
    result.push(candidate.term);if(result.length>=maximum){break;}
  }
  return result;
}