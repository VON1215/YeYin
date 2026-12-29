import { describe, it, beforeAll, expect } from '@ohos/hypium';
import { abilityDelegatorRegistry } from '@kit.TestKit';
import { fileIo as fs } from '@kit.CoreFileKit';
import { util } from '@kit.ArkTS';
import { Library } from '../../../main/ets/service/Library';
import { Speech } from '../../../main/ets/service/Speech';
import { Role, Cast } from '../../../main/ets/model/Listening';

export default function audioResumeFixture(): void {
  describe('AudioResumeFixture', () => {
    beforeAll(async () => {
      if (Library.context) { return; }
      const delegator = abilityDelegatorRegistry.getAbilityDelegator(); const monitor: abilityDelegatorRegistry.AbilityMonitor = { abilityName: 'EntryAbility' };
      await delegator.addAbilityMonitor(monitor); await delegator.startAbility({ bundleName: 'com.yueting.reader', abilityName: 'EntryAbility' });
      const ability = await delegator.waitAbilityMonitor(monitor, 10000); await Library.init(ability.context); await delegator.removeAbilityMonitor(monitor);
    });
    it('prepareNarrationFixture', 0, async () => {
      const path = Library.context.filesDir + '/listening-resume-fixture.txt';
      const paragraphs = [
        '第一章 清晨',
        '清晨的风穿过窗棂，书店里的灯刚刚亮起。',
        '木架上的旧书排得整整齐齐，纸张散发着淡淡的清香。',
        '周伯提着一壶热水走进门，把茶杯放在柜台边。',
        '小雨从街角跑来，手里抱着一本刚刚借完的故事书。',
        '她站在门口轻轻喘息，脸上带着明亮的笑意。',
        '周伯抬头看了看她，问今天怎么来得这样早。',
        '小雨说昨夜的雨声很好听，想把剩下的几页读完。',
        '窗外的梧桐叶上还挂着水珠，路边的石板泛着微光。',
        '柜台上的小钟滴答作响，店里的空气安静而温暖。',
        '小雨在靠窗的位置坐下，翻开了上次夹着书签的那一页。',
        '第二章 午后',
        '午后的阳光慢慢移到了书页上，茶水的热气在桌边升起。',
        '周伯整理好新送来的书，又把门口的绿植浇了一遍。',
        '小雨合上书，轻声说这个故事让她想起了远方的朋友。',
        '第三章 傍晚',
        '傍晚的云被落日染成柔和的橘色，街上传来归家的脚步声。',
        '小雨把书放回木架，向周伯挥手道别。',
        '周伯点点头，说随时欢迎她回来继续读后面的故事。'
      ];
      const file = fs.openSync(path, fs.OpenMode.CREATE | fs.OpenMode.READ_WRITE | fs.OpenMode.TRUNC);
      try { fs.writeSync(file.fd, new util.TextEncoder().encodeInto(paragraphs.join('\n')).buffer); } finally { fs.closeSync(file); }
      const book = await Library.import(path);
      const voices = await Speech.voices();
      // Prefer the offline built-in voice so a clean install never needs an
      // account-bound plugin. Keep the old plugin fixture as a secondary
      // choice for older simulator images that seeded it explicitly.
      const chosen = voices.find((voice) => voice.id === 'system:13')
        || voices.find((voice) => voice.provider === 'plugin' && voice.voiceId === 'celia:cl_14')
        || voices.find((voice) => voice.provider === 'system' && !voice.downloadable);
      expect(!!chosen).assertTrue();
      if (!chosen) { return; }
      await Speech.clearCast(book.id);
      const cast = new Cast();
      const narrator = new Role();
      narrator.name = '旁白';
      narrator.voice = chosen.id;
      narrator.speed = 1.2;
      cast.roles = [narrator];
      cast.updated = Date.now();
      await Speech.saveCast(book.id, cast);
      book.chapter = 0; book.paragraph = 0; book.character = 0;
      await Library.progress(book);
      console.info('JYFIXTURE prepared book=' + book.id + ' chapters=' + book.chapters.length + ' voice=' + chosen.id);
    });
  });
}
