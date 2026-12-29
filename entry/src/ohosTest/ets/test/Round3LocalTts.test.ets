import { describe, it, expect } from '@ohos/hypium';
import { abilityDelegatorRegistry } from '@kit.TestKit';
import { fileIo as fs } from '@kit.CoreFileKit';
import { common } from '@kit.AbilityKit';
import { LocalModelTasks } from '../../../main/ets/service/LocalModelTasks';
import { LocalSynthesis } from '../../../main/ets/service/LocalSynthesis';
import { LocalVoices } from '../../../main/ets/service/LocalVoices';
import { Library } from '../../../main/ets/service/Library';
import { Speech } from '../../../main/ets/service/Speech';
import { chooseRoleVoice } from '../../../main/ets/service/BuiltinVoices';
import { Voice } from '../../../main/ets/model/Voice';

export default function round3LocalTtsTest(): void {
  describe('Round3LocalTts', () => {
    it('boundedZipExtraction', 0, async () => {
      const root = abilityDelegatorRegistry.getAbilityDelegator().getAppContext().cacheDir + '/r3-zip-' + Date.now();
      try {
        for (const name of ['stored', 'deflated']) {
          const model = await LocalModelTasks.prepare(abilityDelegatorRegistry.getAbilityDelegator().getAppContext().cacheDir + '/r3-' + name + '.zip', root);
          const file = fs.openSync(model.directory + '/' + model.model, fs.OpenMode.READ_ONLY);
          try {
            expect(fs.statSync(file.fd).size).assertEqual(270000);
            const bytes = new Uint8Array(270000); expect(fs.readSync(file.fd, bytes.buffer)).assertEqual(bytes.length);
            for (let i = 0; i < bytes.length; i++) { if (bytes[i] !== i % 251) { throw new Error('extracted bytes differ at ' + i); } }
          } finally { fs.closeSync(file); }
        }
        const count = fs.listFileSync(root).length;
        for (const name of ['traversal', 'false-size']) {
          let rejected = false;
          try { await LocalModelTasks.prepare(abilityDelegatorRegistry.getAbilityDelegator().getAppContext().cacheDir + '/r3-' + name + '.zip', root); } catch (_) { rejected = true; }
          expect(rejected).assertTrue(); expect(fs.listFileSync(root).length).assertEqual(count);
        }
        console.info('R3LOCAL ZIP stored/deflated bytes and quota/rollback PASS');
      } finally { if (fs.accessSync(root)) { fs.rmdirSync(root); } }
    });
    it('officialWorkerSynthesizesAndRecovers', 0, async () => {
      const root = abilityDelegatorRegistry.getAbilityDelegator().getAppContext().cacheDir + '/r3-worker-' + Date.now();
      try {
        const model = await LocalModelTasks.prepare(abilityDelegatorRegistry.getAbilityDelegator().getAppContext().cacheDir + '/r3-official-model.zip', root);
        const probe = await LocalSynthesis.request(model, '', 0, 'import', true);
        expect(probe.speakers > 0).assertTrue();
        const first = await LocalSynthesis.request(model, 'Hello. This is an original offline speech test.', 0, 'narration');
        expect(first.pcm.length > 1000).assertTrue(); expect(first.sampleRate >= 8000).assertTrue();
        const cancel = LocalSynthesis.request(model, 'This request must not be delivered after cancellation.', 0, 'preview');
        const caught = cancel.then((): boolean => false, (): boolean => true); LocalSynthesis.cancel('preview');
        expect(await caught).assertTrue();
        const recovered = await LocalSynthesis.request(model, 'Offline speech continues after cancellation.', 0, 'narration');
        expect(recovered.pcm.length > 1000).assertTrue();
        await LocalSynthesis.releaseModel(model.id);
        console.info('R3LOCAL official HAR probe/PCM/cancel/recover PASS bytes=' + recovered.pcm.length);
      } finally { if (fs.accessSync(root)) { fs.rmdirSync(root); } }
    });
    it('installedVoicePreviewsAndCanBeRemoved', 0, async () => {
      const context = abilityDelegatorRegistry.getAbilityDelegator().getAppContext();
      // This path only needs storage directories. It does not open the reading database or settings.
      Library.context = context as common.UIAbilityContext;
      const model = await LocalVoices.install(context.cacheDir + '/r3-zh-model.zip');
      const voice = LocalVoices.list().find((candidate: Voice) => candidate.model === model.id);
      try {
        if (!voice) { throw new Error('Installed voice missing from local catalogue'); }
        expect(voice.provider).assertEqual('local');
        expect(chooseRoleVoice(voice.id, '未知', '', [voice]).voiceId).assertEqual(voice.id);
        const started = Date.now();
        await Speech.previewConcurrent(voice, 1.1);
        expect(Date.now() - started >= 500).assertTrue();
        console.info('R3LOCAL catalogue/role selection/preview AVPlayer complete');
      } finally { await Speech.stopPreview(); await LocalVoices.remove(model.id); }
      expect(LocalVoices.list().some((candidate: Voice) => candidate.model === model.id)).assertFalse();
      expect(fs.accessSync(model.directory)).assertFalse();
    });
  });
}
