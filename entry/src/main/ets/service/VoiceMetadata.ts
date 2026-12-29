import { voiceFieldMissing } from './VoiceManagement';
import type { Voice } from '../model/Voice';
// Initial listening profiles based on the supplied 声桥 catalogue; editable by users.
const CATALOG: string[][] = [
  ['celia:cl_14', '女', '青年,中年', '温婉亲切，经典叙事'],
  ['celia:cl_16', '女', '青年', '柔和，台湾口音'],
  ['celia:cl_24', '女', '青年', '爽朗自然'],
  ['celia:cl_32', '女', '青年', '活泼灵动'],
  ['celia:cl_100', '女', '少年,青年', '轻快可爱'],
  ['celia:cl_101', '男', '青年', '理性清晰'],
  ['celia:cl_102', '男', '青年', '温和谦逊'],
  ['celia:cl_103', '女', '青年,中年', '大气从容'],
  ['celia:cl_104', '女', '青年', '文静轻柔'],
  ['celia:cl_105', '女', '少年,青年', '活泼明快'],
  ['celia:cl_106', '女', '青年', '邻家亲和，有耐心'],
  ['celia:cl_107', '女', '青年,中年', '理性稳重'],
  ['celia:cl_108', '女', '儿童', '天真调皮'],
  ['celia:cl_110', '男', '青年,中年', '爽朗，天津口音'],
  ['celia:cl_111', '男', '青年,中年', '自然，东北口音'],
  ['hw:sg', '男', '中年', '沉稳书卷气，适合旁白'],
  ['hw:by_f', '女', '青年,中年', '清晰端正，播音腔'],
  ['hw:by_m', '男', '青年,中年', '稳重清晰，播音腔'],
  ['hw:csm', '男', '中年', '成熟稳重'],
  ['hw:cxd', '男', '中年,老年', '磁性低沉'],
  ['hw:wrn', '男', '青年', '温柔亲切'],
  ['hw:ygsn', '男', '少年,青年', '阳光清亮'],
  ['hw:zxn', '女', '青年,中年', '知性自然'],
  ['hw:zxyj', '女', '青年,中年', '率性干练'],
  ['hw:qcsn', '女', '少年,青年', '清纯柔和'],
  ['hw:ygns', '女', '少年,青年', '阳光明快'],
  ['hw:rmzt', '男', '儿童,少年', '软萌童声'],
  ['hw:kena', '男', '儿童', '活泼男童'],
  ['hw:kent', '女', '儿童', '可爱女童'],
  ['edge:e_xx2', '女', '青年,中年', '温柔叙事'],
  ['edge:e_xx', '女', '青年', '明亮自然'],
  ['edge:e_xc', '女', '青年,中年', '清晰诵读'],
  ['edge:e_xy', '女', '青年', '温柔治愈'],
  ['edge:e_xh', '女', '青年', '亲和柔和'],
  ['edge:e_you', '女', '儿童,少年', '轻柔故事'],
  ['edge:e_yx', '男', '青年', '温润自然'],
  ['edge:e_yxia', '男', '少年,青年', '阳光清朗'],
  ['edge:e_yh', '男', '青年,中年', '低语柔和'],
  ['edge:e_yf', '男', '青年,中年', '平稳旁白'],
  ['edge:e_mai_bo', '男', '青年,中年', '自然叙事'],
  ['edge:e_mai_mei', '女', '青年,中年', '柔和流畅'],
  ['edge:e_mai_lan', '女', '青年,中年', '清朗叙事'],
  ['edge:e_mai_wei', '男', '青年,中年', '稳健自然'],
  ['edge:e_mai_bo_f', '男', '青年,中年', '自然叙事，快速合成'],
  ['edge:e_mai_mei_f', '女', '青年,中年', '柔和流畅，快速合成']
];
// Exact local manifest names from the reviewed 1.1.94 catalogue. Do not infer
// glued prefixes on unrelated or renamed voices, even if an ID resembles one.
const CATALOG_SHORT_NAMES: string[][] = [
  ['celia:cl_100', '可爱璇子', '璇子'], ['celia:cl_101', '理性阿源', '阿源'], ['celia:cl_102', '谦谦子轩', '子轩'],
  ['celia:cl_103', '大气小玉', '小玉'], ['celia:cl_104', '文静阿言', '阿言'], ['celia:cl_105', '活泼小桃', '小桃'],
  ['celia:cl_106', '邻家阿琪', '阿琪'], ['celia:cl_107', '理性慧慧', '慧慧'], ['celia:cl_108', '天真小欣', '小欣'],
  ['edge:e_xx2', '晓晓2·温柔叙事', '晓晓2'], ['edge:e_xx', '晓晓·明亮', '晓晓'], ['edge:e_xc', '晓辰·诵读', '晓辰'],
  ['edge:e_xy', '晓伊·治愈', '晓伊'], ['edge:e_xh', '晓涵·亲和', '晓涵'], ['edge:e_you', '晓悠·故事', '晓悠'],
  ['edge:e_yx', '云希·温润', '云希'], ['edge:e_yxia', '云夏·阳光', '云夏'], ['edge:e_yh', '云涵·低语', '云涵'],
  ['edge:e_yf', '云帆·旁白', '云帆']
];
export function voiceMetadata(voice: Voice): Voice {
  const preset = voice.provider === 'plugin' && voice.pluginId === 'io.shengqiao.tts' ? CATALOG.find((row: string[]) => row[0] === voice.voiceId) : undefined;
  if (preset) {
    if(voiceFieldMissing(voice,'gender'))voice.gender=preset[1];
    if(voiceFieldMissing(voice,'ages'))voice.ages=preset[2].split(',');
    if(voiceFieldMissing(voice,'description')){voice.description=preset[3];voice.catalogDerivedDescription=true;}
    const catalogueName = voice.name.replace(/\s*[·|｜]\s*/g, '·');
    const display = CATALOG_SHORT_NAMES.find((row: string[]): boolean => row[0] === voice.voiceId && row[1] === catalogueName);
    if (display) { voice.catalogShortName = display[2]; }
  }
  else if (voice.provider === 'system') { voice.ages = ['青年', '中年']; voice.description = '系统离线'; }
  return voice;
}
