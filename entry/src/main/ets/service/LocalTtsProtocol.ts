import { LocalModel } from './LocalModelFormat';
export class LocalTtsRequest {
  id: number = 0;
  action: string = 'generate';
  model: LocalModel = new LocalModel();
  text: string = '';
  speaker: number = 0;
}
export class LocalTtsResponse {
  id: number = 0;
  error: string = '';
  speakers: number = 0;
  sampleRate: number = 0;
  pcm: Uint8Array = new Uint8Array();
}
