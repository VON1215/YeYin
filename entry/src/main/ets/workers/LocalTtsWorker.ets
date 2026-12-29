import worker, { MessageEvents } from '@ohos.worker';
import { OfflineTts, OfflineTtsConfig, TtsInput } from 'sherpa_onnx';
import { LocalTtsRequest, LocalTtsResponse } from '../service/LocalTtsProtocol';
import { localPcm } from '../service/LocalModelFormat';
const port = worker.workerPort;
let engine: OfflineTts | undefined;
port.onmessage = (event: MessageEvents): void => {
  const response = new LocalTtsResponse();
  try {
    const request = JSON.parse(event.data as string) as LocalTtsRequest; response.id = request.id;
    if (!engine) {
      const model = request.model; const config = new OfflineTtsConfig(); config.model.numThreads = 2; config.maxNumSentences = 1;
      const path = (relative: string): string => relative ? model.directory + '/' + relative : '';
      const paths = (relative: string): string => relative ? relative.split(',').map((p: string) => path(p)).join(',') : '';
      if (model.kind === 'vits') {
        config.model.vits.model = path(model.model); config.model.vits.tokens = path(model.tokens);
        config.model.vits.lexicon = paths(model.lexicon); config.model.vits.dataDir = path(model.dataDir);
      } else if (model.kind === 'matcha') {
        config.model.matcha.acousticModel = path(model.model); config.model.matcha.vocoder = path(model.vocoder);
        config.model.matcha.tokens = path(model.tokens); config.model.matcha.lexicon = paths(model.lexicon); config.model.matcha.dataDir = path(model.dataDir);
      } else { throw new Error('此本地模型类型暂不支持'); }
      config.ruleFsts = paths(model.ruleFsts); engine = new OfflineTts(config);
      if (engine.numSpeakers < 1 || engine.numSpeakers > 1024 || engine.sampleRate < 8000 || engine.sampleRate > 96000) { throw new Error('本地模型参数无效'); }
    }
    response.speakers = engine.numSpeakers; response.sampleRate = engine.sampleRate;
    if (request.action !== 'probe') {
      if (!Number.isInteger(request.speaker) || request.speaker < 0 || request.speaker >= engine.numSpeakers) { throw new Error('本地音色编号无效'); }
      if (!request.text.trim() || request.text.length > 1500) { throw new Error('本地朗读文字长度须在 1–1500 字之间'); }
      const input = new TtsInput(); input.text = request.text; input.sid = request.speaker; input.speed = 1; input.enableExternalBuffer = false;
      const audio = engine.generate(input); response.sampleRate = audio.sampleRate; response.pcm = localPcm(audio.samples, audio.sampleRate);
    }
  } catch (_) { response.error = '本地模型初始化或合成失败，请检查模型类型、完整性和可用内存'; }
  port.postMessage(response, response.pcm.length ? [response.pcm.buffer] : []);
};
