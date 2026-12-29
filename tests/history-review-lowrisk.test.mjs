import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const etsRoot = fileURLToPath(new URL('../entry/src/main/ets/', import.meta.url));

function source(relative) {
  return readFileSync(join(etsRoot, relative), 'utf8').replace(/\r\n/g, '\n');
}

function slice(text, start, end) {
  const from = text.indexOf(start);
  assert.ok(from >= 0, `missing source start: ${start}`);
  const to = text.indexOf(end, from + start.length);
  assert.ok(to > from, `missing source end after ${start}: ${end}`);
  return text.slice(from, to);
}

function allEtsFiles(dir) {
  const found = [];
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) {
      found.push(...allEtsFiles(full));
    } else if (name.endsWith('.ets')) {
      found.push(full);
    }
  }
  return found;
}

const reader = source('pages/Reader.ets');
const listening = source('pages/Listening.ets');
const listeningPanel = source('components/ListeningPanel.ets');
const voiceManager = source('pages/VoiceManager.ets');
const speech = source('service/Speech.ets');
const settings = source('pages/Settings.ets');
const fontCatalog = source('service/FontCatalog.ets');
const books = source('model/Books.ets');

test('T09: 阅读工具只保留替换规则与书籍设置，书签/笔记入口仍可达', () => {
  const more = slice(reader, '  @Builder morePanel() {', '  @Builder listeningPanel() {');
  assert.match(more, /\.id\('readingMorePanel'\)/);
  assert.equal((more.match(/\bButton\s*\(/g) ?? []).length, 2, 'more panel exposes exactly two actions');
  assert.ok(more.includes("Button('本书替换规则')"));
  assert.ok(more.includes("Button('书籍设置').id('readerBookSettings')"));
  assert.ok(more.includes("this.manageReplacements = true"));
  assert.ok(more.includes('this.requestBookSettings()'));
  const settingsEntry = slice(reader, '  private requestBookSettings(): void {', '  private applyWindowStyle(): void {');
  assert.match(settingsEntry, /pushUrl\(\{ url: 'pages\/Settings', params: \{ section: 'reader' \} \}\)/);

  for (const legacy of ['添加本页书签', '写笔记', '下滑正文切换书签', '长按选字写笔记']) {
    assert.ok(!more.includes(legacy), `more panel must not contain the retired hint/action: ${legacy}`);
  }
  assert.ok(!reader.includes("Button('添加本页书签')"), 'the retired add-bookmark button stays removed');
  assert.ok(reader.includes("'已添加本页书签'"), 'bookmark confirmation toast remains available from the retained entry points');
  assert.ok(!reader.includes('下滑正文切换书签'), 'the retired gesture-coaching copy stays removed');
  assert.ok(!reader.includes('长按选字写笔记'), 'the retired note-coaching copy stays removed');

  assert.match(reader, /private async bookmark\(\): Promise<void>/);
  assert.match(reader, /\.id\('pageBookmarkFlag'\)/);
  assert.ok(reader.includes('offsetY > 70'), 'pull-down bookmark gesture is retained');
  assert.ok(reader.includes("Button('笔记').id('selectionNote')"), 'selection toolbar note entry is retained');
  assert.ok(reader.includes('this.showNote = true'), 'selection note action still opens the note sheet');
});

test('A01: “预听”与“正在试听”旧文案已清除，试听入口统一为“试听/停止试听”', () => {
  for (const file of allEtsFiles(etsRoot)) {
    const text = readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
    assert.ok(!text.includes('预听'), `stale preview wording in ${file}`);
    assert.ok(!text.includes('正在试听'), `placeholder wording in ${file}`);
  }
  for (const [name, text] of [['Listening.ets', listening], ['ListeningPanel.ets', listeningPanel]]) {
    assert.ok(text.includes("'停止试听 ' + owner : '试听 ' + owner"), `${name} keeps the unified accessibility labels`);
    assert.ok(text.includes("'试听 '") || text.includes("'停止试听 '"), `${name} exposes preview wording`);
  }
  assert.ok(voiceManager.includes("accessibilityText('试听 ' + voice.name)"), 'voice manager keeps the unified preview label');
});

test('A03: 试听点击后直接播放，不写“正在试听”占位；旧页保留提示，N113 面板改并发试听', () => {
  const oldPagePreview = slice(listening, 'private async previewVoice(', '@Builder previewButton(');
  const panelPreview = slice(listeningPanel, 'private async previewVoice(', '@Builder previewButton(');
  assert.ok(oldPagePreview.includes('await Speech.preview(voice, speed, owner);'), 'legacy Listening.ets awaits direct preview playback');
  assert.ok(oldPagePreview.includes('if (blocked)'), 'legacy Listening.ets keeps the active-session preview guard');
  assert.ok(oldPagePreview.includes('showToast({ message: blocked })'), 'legacy Listening.ets keeps the blocked-preview error prompt');
  assert.ok(oldPagePreview.includes("showToast({ message: (e as Error).message })"), 'legacy Listening.ets keeps the preview failure prompt');
  assert.ok(oldPagePreview.includes('this.previewPlaying = false;'), 'legacy Listening.ets clears the preview state on stop/failure');
  assert.ok(!oldPagePreview.includes('正在试听'), 'legacy Listening.ets must not enter a placeholder preview state');

  assert.ok(panelPreview.includes('await Speech.previewConcurrent(voice, speed, owner);'), 'N113 compact panel previews on the dedicated channel');
  assert.ok(panelPreview.includes('await Speech.stopPreview();'), 'N113 panel toggle stops only the dedicated preview channel');
  assert.ok(!panelPreview.includes('Speech.previewBlockedMessage()'), 'N113 preview no longer blocks narration');
  assert.ok(!panelPreview.includes('正在试听'), 'compact panel must not publish a placeholder state');
  assert.ok(panelPreview.includes("showToast({ message: (e as Error).message })"), 'panel keeps preview failure feedback');
  assert.ok(panelPreview.includes('this.previewPlaying = false;'), 'panel clears preview state on stop/failure');
  assert.ok(!speech.includes('正在试听'), 'Speech.preview never publishes a fake preview placeholder');
  assert.ok(speech.includes('static async preview(voice: Voice, speed: number = 1, owner: string = voice.id): Promise<void>'));
});

test('A16: 听书页不再提供“从当前位置朗读”，阅读器悬浮听书键保留', () => {
  for (const file of allEtsFiles(etsRoot)) {
    const text = readFileSync(file, 'utf8');
    assert.ok(!text.includes('从当前位置朗读'), `retired entry wording in ${file}`);
  }
  for (const [name, text] of [['Listening.ets', listening], ['ListeningPanel.ets', listeningPanel]]) {
    assert.ok(!/Speech\.toggle|Speech\.start/.test(text), `${name} has no page-start listening entry`);
  }
  assert.ok(reader.includes(".id('readerFloatingListen').width('100%').constraintSize({ maxWidth: 280 })"), 'reader floating listening card remains');
  for (const id of ['readerFloatingOpenPlayer', 'readerFloatingPrevious', 'readerFloatingToggle', 'readerFloatingNext']) {
    assert.ok(reader.includes(`.id('${id}')`), `floating listening card is missing ${id}`);
  }
  assert.match(reader, /\.id\('readerFloatingToggle'\)[^\n]*\.onClick\(\(\) => \{ this\.toggleSpeech\(\); \}\)/);
  assert.match(reader, /private async toggleSpeech\(\): Promise<void>/);
  assert.match(reader, /\.id\('readerListenFromPage'\)/);
  assert.ok(reader.includes("Button('从本页听').id('readerListenFromPage')"), 'separate start-from-this-page control is unchanged');
});

test('P03: 字体/排版面板只保留阅读外观设置，翻页动画入口位于个人设置', () => {
  const style = slice(reader, '  @Builder stylePanel() {', '  @Builder morePanel() {');
  for (const retired of ['翻页动画', '音量键翻页', '翻页方式', 'pageAnimation', 'PageTurn', 'pageTurn']) {
    assert.ok(!style.includes(retired), `font/layout panel must not expose page-turn setting: ${retired}`);
  }
  for (const id of ['readingStylePanel', 'readingTraditional', 'readingFontPicker', 'readingCustomLayout',
    'readingFontImport', 'readingMoreBackgrounds']) {
    assert.ok(style.includes(`.id('${id}')`), `style panel is missing ${id}`);
  }
  assert.ok(style.includes("id('readingPreset_' + index)"), 'three typography presets remain available');
  assert.ok(style.includes("id('themeChip_") || style.includes('themeChip'), 'background theme choices remain available');
  assert.ok(settings.includes("this.t('翻页动画')"), 'page-turn animation lives in personal Settings');
  assert.ok(settings.includes("this.t('音量键翻页')"), 'volume-key page turning lives in personal Settings');
  assert.ok(settings.includes(".id('pageMotionEntry')") && settings.includes('this.openPageMotion()'), 'Settings still owns the page-turn animation entry');
  assert.match(settings, /@Builder pageMotionPicker\(\)[\s\S]*?PageHeader\(\{ title: this\.t\('翻页动画'\)[\s\S]*?ForEach\(PAGE_MOTIONS/);
});

test('R05: 默认选择系统字体，空 fontFamily 明确映射为系统默认字体', () => {
  assert.ok(fontCatalog.includes("label: '系统字体', family: ''"), 'system option is the empty-family default');
  assert.ok(fontCatalog.includes("return { key: 'system', label: '系统字体', family: '', detail: '跟随设备默认字体' };"));
  assert.match(fontCatalog, /static labelFor\(family: string, options: ReaderFontOption\[\]\): string \{\s*if \(!family\) \{ return '系统字体'; \}/);
  assert.match(fontCatalog, /static renderFamily\(family: string\): string \{\s*return family \? family : DEFAULT_READER_FONT;/);
  assert.ok(books.includes('export class ReadingStyle {') && books.includes("  fontFamily: string = '';"), 'saved style defaults to the empty family');
  assert.ok(reader.includes('@State fontFamily: string = \'\';'));
  assert.ok(reader.includes('@State fontOptions: ReaderFontOption[] = [SystemFontCatalog.systemOption()];'));
  assert.ok(reader.includes('private renderFontFamily(): string { return SystemFontCatalog.renderFamily(this.fontFamily); }'));
  assert.ok(reader.includes('private fontLabel(): string { return SystemFontCatalog.labelFor(this.fontFamily, this.fontOptions); }'));
  assert.ok(reader.includes("Text(this.fontLabel())"));
});

test('N48: 新旧听书入口共用当前文本/角色分析说明，长说明保留换行与滚动容器', () => {
  const explanation = '角色音色和语速跨章节保留，只影响本书。启用多角色朗读并配置模型后，会分析当前章角色并提前准备下一章；待分析章节的文字会发送至你配置的接口。未分析角色时默认只用旁白朗读全文。';
  for (const [name, text] of [['Listening.ets', listening], ['ListeningPanel.ets', listeningPanel]]) {
    assert.ok(text.includes(explanation), `${name} keeps the current-text / model explanation`);
    assert.equal((text.match(/\.id\('listeningExplanation'\)/g) ?? []).length, 1, `${name} keeps one stable explanation id`);
    assert.match(text, /\.fontSize\(12\)[\s\S]{0,220}\.width\('100%'\)/, `${name} keeps readable wrapping metadata`);
  }
  const oldExplanation = listening.split('\n').find((line) => line.includes("id('listeningExplanation')"));
  assert.ok(oldExplanation && !oldExplanation.includes('maxLines'), 'standalone Listening page must not clamp the explanation');
  const panelExplanation = slice(listeningPanel, "Text('角色音色和语速跨章节保留", "Button('管理音色与模型')");
  assert.ok(panelExplanation.includes(".id('listeningExplanation')"));
  assert.ok(!panelExplanation.includes('maxLines'), 'embedded panel explanation must not clamp the long copy');
  assert.ok(panelExplanation.includes('.width(\'100%\')'));

  assert.ok(listening.includes('Scroll(this.mainScroller)'), 'standalone Listening page keeps its scroll container');
  const listView = slice(listeningPanel, '  @Builder listView() {', '  @Builder voiceRow(');
  assert.ok(listView.includes('Scroll() {'), 'embedded panel keeps scrolling its long character list and explanation');
  assert.ok(listView.indexOf("Text('角色音色和语速跨章节保留") > listView.indexOf('Scroll() {'));
  assert.ok(!/已采用指定文本|请上传新文件|重新导入以更新说明/.test(readingAndListeningText()), 'no stale “re-import to refresh explanation” copy is shown');
});

function readingAndListeningText() {
  return [listening, listeningPanel].join('\n');
}
