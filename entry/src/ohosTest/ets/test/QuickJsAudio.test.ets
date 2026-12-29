import { describe, it, expect } from '@ohos/hypium';
import { JSScriptSession } from '@devzeng/quickjs';
export default function quickJsAudioTest(): void {
  describe('QuickJsAudio', () => {
    it('returnsAudioBytesWithoutAnInputImage', 0, async () => {
      const runtime = new JSScriptSession((): string => 'null');
      try {
        const prepared = await runtime.evaluate('globalThis.audio=new Uint8Array([82,73,70,70]);true'); expect(prepared.success).assertTrue();
        const result = await runtime.evaluateBinary('audio.buffer', new Uint8Array(), 'audio-regression.js', 1000);
        expect(result.success).assertTrue(); expect(result.bytes.length).assertEqual(4); expect(result.bytes[0]).assertEqual(82);
      } finally { runtime.release(); }
    });
  });
}
