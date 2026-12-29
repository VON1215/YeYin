import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const read = (path) => readFileSync(new URL(path, root), 'utf8');
const reader = read('entry/src/main/ets/pages/Reader.ets');
const audioHelper = read('tests/AudioSessionUi.ps1');

const between = (text, start, end) => {
  const from = text.indexOf(start);
  const to = text.indexOf(end, from + start.length);
  assert.ok(from >= 0 && to > from, `missing markers: ${start} ... ${end}`);
  return text.slice(from, to);
};

test('N144 lower-right entry is a text-free 50vp circle that always enters Player and pulses while reading', () => {
  const button = between(
    reader,
    '  @Builder floatingListenButton() {',
    '  @Builder floatingListeningCard() {',
  );
  assert.match(button, /\.id\('readerFloatingListen'\)\.width\(50\)\.height\(50\)/);
  assert.ok(button.includes("AppIcon({ name: this.sessionPlaying ? 'audio-lines' : (this.sessionActive ? 'play' : 'headphones'), iconSize: 24, light: !this.sessionActive })"));
  assert.ok(button.includes('this.sessionActive ? this.tv().accentSoft : this.tv().primary'));
  assert.ok(button.includes('.border({ width: this.sessionActive ? 2 : 0, color: this.sessionActive ? this.tv().accentSoft : this.tv().primary })'), 'the border keeps the same colour as its fill in every state');
  assert.ok(!/(?<![A-Za-z])Text\(/.test(button), 'collapsed entry has no visible label');
  assert.ok(button.includes("this.sessionActive ? (this.sessionPlaying ? '正在朗读，进入听书页' : '继续朗读并进入听书页') : '听书'"));
  assert.ok(button.includes('this.handleFloatingListen()'));
  assert.ok(button.includes('.scale({ x: this.sessionPlaying && this.listenPulse ? 1.08 : 1'));
  assert.ok(button.includes('.opacity(this.sessionPlaying && !this.listenPulse ? 0.86 : 1)'));
  assert.ok(button.includes('.animation({ duration: 760, curve: Curve.EaseInOut })'));
  const handler = between(reader, '  private async handleFloatingListen(): Promise<void> {', '  private clearListeningTimer(): void {');
  assert.ok(!handler.includes('toggleSpeech'), 'the circle never pauses or resumes in place anymore');
  assert.ok(!handler.includes('stopSpeechFromFloating'), 'the right circle must not close the live session');
  assert.ok(handler.includes('await this.startSpeechAndOpenPlayer()'));
  const entry = between(reader, '  private async startSpeechAndOpenPlayer(): Promise<void> {', '  private async stopSpeechFromFloating(): Promise<void> {');
  assert.ok(entry.includes('if (!Speech.playing) { this.toggleSpeech().catch((): void => {}); }'), 'a paused live session resumes before Player opens');
  assert.ok(entry.includes('await this.openPlayerFromFloating()'));
});

test('N144 the low-right circle is rendered in compact form with the independent X only while a session is active', () => {
  const build = reader.slice(reader.lastIndexOf('  build() {'));
  assert.match(build, /Row\(\) \{\s*if \(this\.sessionActive\) \{ this\.floatingStopButton\(\) \}\s*Blank\(\)\s*this\.floatingListenButton\(\)\s*\}/);
  assert.ok(!build.includes('this.floatingListeningCard()'), 'the old horizontal card is not rendered in Reader');
  assert.ok(build.includes('this.floatingStopButton()'), 'the X is shown only via the sessionActive branch');
});

test('N130 keeps the bottom toolbar listening button unchanged and the audio helper taps the circle when idle', () => {
  assert.ok(reader.includes(".id('readerListen').accessibilityText('听书').onClick(() => { this.save(); this.controls = false; this.showListening = true; })"));
  assert.ok(audioHelper.includes("$circle = Wait-UiNode $Device 'readerFloatingListen' 8"));
  assert.ok(audioHelper.includes("Click-UiNode $Device $circle"));
  assert.ok(audioHelper.includes("Wait-UiNode $Device 'playerPage' 12"));
  assert.ok(!audioHelper.includes("Wait-UiNode $Device 'readerFloatingToggle' 12"), 'old card toggle is not used as start signal');
});
