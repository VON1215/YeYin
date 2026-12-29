import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { contrastRatio, MIN_TEXT_CONTRAST } from '../entry/src/main/ets/model/ColorContrast.ts';
import {
  READER_IMAGE_DIRECTORY,
  READER_IMAGE_INK,
  READER_IMAGE_MAX_BYTES,
  READER_IMAGE_SCRIM,
  READER_IMAGE_WINDOW_BG,
  READER_TEXTURE_PALETTES,
  READER_TEXTURE_THEMES,
  readerBackgroundAbsolutePath,
  readerBackgroundExtension,
  readerBackgroundFileName,
  readerBackgroundStoredPath,
  readerTextureKey
} from '../entry/src/main/ets/model/ReaderTheme.ts';
import {
  READER_STYLE_BACKGROUND_HEIGHT,
  READER_STYLE_BASE_HEIGHT,
  readerStylePanelHeight
} from '../entry/src/main/ets/model/ReaderPanelLayout.ts';

const root = new URL('../', import.meta.url);
const read = (path) => readFileSync(new URL(path, root), 'utf8').replace(/\r\n/g, '\n');
const reader = read('entry/src/main/ets/pages/Reader.ets');
const books = read('entry/src/main/ets/model/Books.ets');
const library = read('entry/src/main/ets/service/Library.ets');
const deviceScript = read('tests/N131BackgroundImageRegression.ps1');

function sliceBetween(source, start, end) {
  const from = source.indexOf(start);
  const to = source.indexOf(end, from + start.length);
  assert.ok(from >= 0 && to > from, `missing section: ${start} .. ${end}`);
  return source.slice(from, to);
}

function rgb(hex) {
  const value = hex.replace('#', '');
  return [parseInt(value.substring(0, 2), 16), parseInt(value.substring(2, 4), 16), parseInt(value.substring(4, 6), 16)];
}

// The ArkUI colour is #AARRGGBB: the first byte is alpha, the remainder is the
// overlay colour (black for the reader photo scrim).
function compositeScrim(baseHex, scrimHex) {
  const value = scrimHex.replace('#', '');
  const alpha = parseInt(value.substring(0, 2), 16) / 255;
  const overlay = rgb('#' + value.substring(2, 8));
  const base = rgb(baseHex);
  const mixed = base.map((channel, index) => Math.round(channel * (1 - alpha) + overlay[index] * alpha));
  return '#' + mixed.map((channel) => channel.toString(16).padStart(2, '0')).join('');
}

function maxPatternContrast(svg, base) {
  const groups = [...svg.matchAll(/<g\b([^>]*)>/g)].map((match) => match[1]);
  let best = 1;
  for (const attrs of groups) {
    const stroke = attrs.match(/\bstroke="(#[0-9a-fA-F]{6})"/);
    const fill = attrs.match(/\bfill="(#[0-9a-fA-F]{6})"/);
    const color = stroke ? stroke[1] : fill ? fill[1] : '';
    if (!color || color.toLowerCase() === base.toLowerCase() || color.toLowerCase() === '#ffffff') { continue; }
    const opacity = Number((attrs.match(/\b(?:stroke|fill)-opacity="([0-9.]+)"/) || [0, '1'])[1]);
    const under = compositeScrim(base, '#' + Math.round(opacity * 255).toString(16).padStart(2, '0') + color.substring(1));
    best = Math.max(best, contrastRatio(under, base));
  }
  return best;
}

test('N131 photo filenames and paths are a single validated basename under reader-backgrounds', () => {
  assert.equal(READER_IMAGE_DIRECTORY, 'reader-backgrounds');
  assert.equal(READER_IMAGE_MAX_BYTES, 25 * 1024 * 1024);
  assert.equal(readerBackgroundExtension('content://media/external/images/IMG_001.JPG?token=1#frag'), '.jpg');
  assert.equal(readerBackgroundExtension('/tmp/photo.WEBP?download=1'), '.webp');
  assert.equal(readerBackgroundExtension('photo-without-extension'), '.jpg');
  assert.equal(readerBackgroundExtension(''), '.jpg');

  const filename = readerBackgroundFileName(1735000000000, 'content://photo.PNG?size=large');
  assert.match(filename, /^reader-bg-[a-z0-9]+\.png$/);
  assert.equal(readerBackgroundFileName(-1, ''), 'reader-bg-0.jpg');
  assert.equal(readerBackgroundStoredPath(filename), READER_IMAGE_DIRECTORY + '/' + filename);
  assert.equal(readerBackgroundAbsolutePath('/data/storage/files', filename), '/data/storage/files/' + READER_IMAGE_DIRECTORY + '/' + filename);
  assert.equal(readerBackgroundAbsolutePath('/data/storage/files/', filename), '/data/storage/files/' + READER_IMAGE_DIRECTORY + '/' + filename);

  for (const invalid of ['', '  ', '../reader-bg-abc.jpg', 'reader-bg-abc/../../x.jpg', 'reader-backgrounds/reader-bg-abc.jpg', '/data/files/reader-backgrounds/reader-bg-abc.jpg', 'reader-bg-ABC.jpg', 'reader-bg-abc.exe', 'reader-bg-.jpg', 'reader-bg-abc.jpg?x=1', 'reader-bg-abc.jpg\\x']) {
    assert.equal(readerBackgroundStoredPath(invalid), '', `must reject persisted path: ${invalid}`);
  }
  assert.equal(readerBackgroundAbsolutePath('', filename), '');
  assert.equal(readerBackgroundAbsolutePath('/data/storage/files', '../reader-bg-abc.jpg'), '');
});

test('N131 the photo scrim keeps the warm ink above AA contrast for any image, including pure white', () => {
  // 60% black over pure white is the brightest possible composited background.
  assert.equal(compositeScrim('#ffffff', READER_IMAGE_SCRIM), '#666666');
  const whiteContrast = contrastRatio(READER_IMAGE_INK, '#666666');
  assert.ok(whiteContrast >= MIN_TEXT_CONTRAST, `photo ink contrast on white worst case is ${whiteContrast.toFixed(2)}`);
  assert.ok(whiteContrast >= 5, 'the N131 contrast margin should exceed 5:1');

  const sampleBackgrounds = ['#ffffff', '#000000', '#f1eddf', '#dae5ec', '#efdfdf', '#dbe8d7', '#7f7f7f', '#ff3b30', '#34c759', '#007aff'];
  for (const theme of READER_TEXTURE_THEMES) { sampleBackgrounds.push(READER_TEXTURE_PALETTES[theme].bg); }
  for (const background of sampleBackgrounds) {
    const over = compositeScrim(background, READER_IMAGE_SCRIM);
    assert.ok(contrastRatio(READER_IMAGE_INK, over) >= MIN_TEXT_CONTRAST, `photo ink failed AA over ${background}`);
  }
  assert.ok(contrastRatio(READER_IMAGE_INK, READER_IMAGE_WINDOW_BG) >= MIN_TEXT_CONTRAST, 'window bars need readable photo ink');
  assert.ok(contrastRatio(READER_IMAGE_INK, '#262b25') >= 4.5);
});

test('N131 all six textures ship as opaque 192px PNG tiles with visible pattern sources', () => {
  for (const theme of READER_TEXTURE_THEMES) {
    const key = readerTextureKey(theme);
    assert.ok(key, 'texture key missing: ' + theme);
    const base = READER_TEXTURE_PALETTES[theme].bg.toLowerCase();
    const pngPath = `entry/src/main/resources/base/media/reader_texture_${key}.png`;
    const svgPath = `entry/src/main/resources/base/media/reader_texture_${key}.svg`;
    assert.ok(existsSync(new URL(pngPath, root)), `${key}: missing PNG texture; ArkUI backgroundImage does not support SVG`);
    assert.equal(existsSync(new URL(svgPath, root)), false, `${key}: the old SVG must not shadow the PNG media resource`);
    const png = readFileSync(new URL(pngPath, root));
    assert.deepEqual([...png.subarray(0, 8)], [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], `${key}: not a PNG file`);
    assert.equal(png.readUInt32BE(16), 192, `${key}: texture PNG width must be 192px`);
    assert.equal(png.readUInt32BE(20), 192, `${key}: texture PNG height must be 192px`);
    assert.ok(png.length > 1000, `${key}: texture PNG is unexpectedly empty`);
    const svg = read(`tests/fixtures/reader_texture_sources/reader_texture_${key}.svg`);
    assert.match(svg, /^<svg\b[^>]*width="96"[^>]*height="96"[^>]*viewBox="0 0 96 96"/, `${key}: unexpected SVG canvas`);
    const backdrop = svg.match(/<rect width="96" height="96" fill="(#[0-9a-fA-F]{6})"\/>/);
    assert.ok(backdrop, `${key}: missing an opaque palette base rect (the old transparent SVGs let the flat surface hide the tile)`);
    assert.equal(backdrop[1].toLowerCase(), base, `${key}: opaque tile base must match its palette bg for seamless full-screen tiling`);
    assert.ok((svg.match(/<path\b|<circle\b|<rect\b/g) || []).length - 1 >= 8, `${key}: pattern is too sparse to read`);
    assert.ok((svg.match(/stroke-opacity|fill-opacity/g) || []).length >= 2, `${key}: missing layered opacity`);
    const strongest = maxPatternContrast(svg, base);
    assert.ok(strongest >= 1.22, `${key}: pattern contrast ${strongest.toFixed(2)} is too faint for the 38vp chip`);
  }

  const textureChip = sliceBetween(reader, '@Builder textureChip(theme: string, size: number)', '@Builder stylePanel()');
  assert.match(textureChip, /backgroundImage\(this\.textureSource\(theme\), ImageRepeat\.XY\)\.backgroundImageSize\(\{ width: size, height: size \}\)/, 'texture chip must render one full 192px PNG tile, not a cropped fixed 64px quadrant');
  assert.doesNotMatch(textureChip, /width:\s*64/, 'the old fixed 64px tile crop must be gone');
  assert.match(textureChip, /this\.themeSelected\(theme\)/, 'texture selection must be hidden while a photo is active');
  assert.match(reader, /this\.textureChip\(theme, 38\)/, 'texture swatches need the larger 38vp circle');
  assert.match(reader, /\.id\('readingTheme_' \+ theme\)\.accessibilityText\('纹理背景 ' \+ theme/, 'texture IDs and accessible names must survive');
});

test('N131 background sheet uses the typography height and replaces the X with a photo plus without losing the back button', () => {
  assert.equal(READER_STYLE_BASE_HEIGHT, 260);
  assert.equal(READER_STYLE_BACKGROUND_HEIGHT, 280);
  assert.equal(readerStylePanelHeight(2), 280);
  assert.ok(readerStylePanelHeight(2) > readerStylePanelHeight(0));

  const style = sliceBetween(reader, '@Builder stylePanel()', '@Builder morePanel()');
  const normalHeader = sliceBetween(style, 'if (this.styleSection !== 4) {', 'if (this.styleSection === 4) {');
  assert.match(normalHeader, /id\('readingStyleBack'\)/, 'more-backgrounds still needs a back button to reach the base sheet close X');
  assert.match(normalHeader, /else if \(this\.styleSection === 2\) \{[\s\S]*?id\('readingBgImport'\)[\s\S]*?onClick\(\(\) => this\.importBackgroundImage\(\)\)/, 'section 2 header must use the plus picker action');
  const section2Branch = normalHeader.slice(normalHeader.indexOf('else if (this.styleSection === 2) {'), normalHeader.indexOf('} else {', normalHeader.indexOf('else if (this.styleSection === 2) {')));
  assert.doesNotMatch(section2Branch, /readingStyleClose/, 'section 2 must not render the old X');
  assert.ok(normalHeader.indexOf("id('readingFontImport')") < normalHeader.indexOf("else if (this.styleSection === 2)"), 'font import and base close must remain intact');
  assert.match(normalHeader, /id\('readingStyleClose'\)[\s\S]*?onClick\(\(\) => this\.showStyle = false\)/);

  const section2Start = style.indexOf('      } else if (this.styleSection === 2) {\n        Column({ space: 8 }) {');
  const section2End = style.indexOf('      } else if (this.styleSection === 4) {', section2Start);
  assert.ok(section2Start > 0 && section2End > section2Start, 'section 2 body must be present');
  const section2 = style.slice(section2Start, section2End);
  assert.match(section2, /Text\('图片背景已启用 · 选纯色或纹理可移除'\)\.id\('readingBgImageActive'\)/, 'an active photo needs a visible removal hint');
  assert.match(section2, /this\.textureChip\(theme, 38\)/);
  assert.match(section2, /this\.customThemeChip\(\)/);
  assert.doesNotMatch(section2, /readingStyleClose/);
});

test('N131 Reader imports, copies and restores a sandboxed photo with safe failure rollback', () => {
  assert.match(reader, /import \{ fileIo as fs, picker \} from '@kit\.CoreFileKit';/);
  assert.doesNotMatch(reader, /photoAccessHelper/, 'the background picker must not depend on the photo gallery');
  assert.match(reader, /@State backgroundImageFile: string = '';/);
  assert.match(reader, /private hasImageBackground\(\): boolean \{ return this\.backgroundImageFile\.length > 0; \}/);
  assert.match(reader, /private backgroundImagePath\(\): string \{ return readerBackgroundAbsolutePath\(this\.context\(\)\.filesDir, this\.backgroundImageFile\); \}/);
  assert.match(reader, /private backgroundImageUri\(\): string \{ const path: string = this\.backgroundImagePath\(\); return path \? 'file:\/\/' \+ path : ''; \}/);
  assert.equal((reader.match(/this\.restoreImageBackground\(\)/g) || []).length, 2, 'restore must run at page creation and every onPageShow');
  assert.match(sliceBetween(reader, 'aboutToAppear(): void {', 'onPageShow(): void {'), /this\.restoreImageBackground\(\)/);
  assert.match(sliceBetween(reader, 'onPageShow(): void {', 'private async loadReplacements()'), /this\.restoreImageBackground\(\)/);

  const restore = sliceBetween(reader, 'private restoreImageBackground(): void {', 'private async importBackgroundImage()');
  assert.match(restore, /const stored: string = \(Library\.style\.backgroundImage \|\| ''\)\.trim\(\);/);
  assert.match(restore, /const relative: string = readerBackgroundStoredPath\(stored\);/);
  assert.match(restore, /const path: string = readerBackgroundAbsolutePath\(this\.context\(\)\.filesDir, stored\);/);
  assert.match(restore, /if \(relative && path\) \{[\s\S]*?fs\.accessSync\(path\)/);
  assert.match(restore, /this\.backgroundImageFile = stored;[\s\S]*?Library\.style\.backgroundImage = stored;/, 'state and preference must both keep the validated filename, never the reader-backgrounds/ relative prefix');
  assert.match(restore, /this\.backgroundImageFile = '';[\s\S]*?Library\.style\.backgroundImage = '';[\s\S]*?Library\.styleSave\(\)\.catch/, 'missing or tampered files must degrade to the underlying theme');

  const imp = sliceBetween(reader, 'private async importBackgroundImage()', 'private async importFont()');
  assert.match(imp, /if \(this\.backgroundImporting\) \{ return; \}/, 'double taps must not open two pickers or race writes');
  assert.match(imp, /new picker\.DocumentSelectOptions\(\)/);
  assert.match(imp, /options\.fileSuffixFilters = \['图片 \(.*\)\|.*'\];/);
  assert.match(imp, /options\.maxSelectNumber = 1;/);
  assert.match(imp, /new picker\.DocumentViewPicker\(this\.context\(\)\)\.select\(options\)/);
  assert.match(imp, /if \(!uris\.length\) \{ return; \}/, 'cancelling the picker must be a no-op');
  assert.match(imp, /srcFd = fs\.openSync\(source, fs\.OpenMode\.READ_ONLY\)\.fd;/);
  assert.match(imp, /const size: number = fs\.statSync\(srcFd\)\.size;/);
  assert.match(imp, /if \(size <= 0 \|\| size > READER_IMAGE_MAX_BYTES\)/);
  assert.match(imp, /this\.context\(\)\.filesDir \+ '\/' \+ READER_IMAGE_DIRECTORY/);
  assert.match(imp, /fs\.mkdirSync\(dir, true\)/);
  assert.match(imp, /stored = readerBackgroundFileName\(Date\.now\(\), source\);/);
  assert.match(imp, /fs\.openSync\(destPath, fs\.OpenMode\.CREATE \| fs\.OpenMode\.WRITE_ONLY \| fs\.OpenMode\.TRUNC\)\.fd/);
  assert.match(imp, /fs\.copyFileSync\(srcFd, destFd\)/);
  assert.match(imp, /const copied: number = fs\.statSync\(destPath\)\.size;/);
  assert.match(imp, /if \(copied !== size\) \{ throw new Error\('copied size mismatch'\); \}/);
  assert.match(imp, /Library\.style\.backgroundImage = stored;[\s\S]*?await Library\.styleSave\(\);[\s\S]*?Library\.style\.backgroundImage = previousStyle;/, 'a failed preference write must roll back the preference');
  assert.match(imp, /this\.backgroundImageFile = stored;[\s\S]*?committed = true;[\s\S]*?this\.removeBackgroundFile\(previous\);/, 'old photo cleanup only after the new photo is committed');
  assert.match(imp, /this\.styleSection = 0;[\s\S]*?this\.showStyle = false;[\s\S]*?this\.applyWindowStyle\(\);/);
  assert.match(imp, /if \(stored && !committed\) \{ this\.removeBackgroundFile\(stored\); \}/, 'failed imports must not leave orphan files');
  assert.match(imp, /finally \{[\s\S]*?fs\.closeSync\(destFd\)[\s\S]*?fs\.closeSync\(srcFd\)[\s\S]*?this\.backgroundImporting = false;/, 'both file handles and the import lock must be released');

  const clear = sliceBetween(reader, 'private clearImageBackground(): boolean {', '// N131: the preference');
  assert.match(clear, /this\.backgroundImageFile = '';[\s\S]*?Library\.style\.backgroundImage = '';[\s\S]*?this\.removeBackgroundFile\(previous\);/);
  assert.match(reader, /private chooseTheme\(theme: string\): void \{[\s\S]*?const hadImage: boolean = this\.clearImageBackground\(\);[\s\S]*?Library\.styleSave\(\)/);
  assert.match(reader, /private applyCustomBackground\(color: string\): void \{[\s\S]*?const hadImage: boolean = this\.clearImageBackground\(\);/);
});

test('N131 the photo is a reading overlay over the preserved colour theme, not a new theme palette', () => {
  assert.match(reader, /private themeSelected\(theme: string\): boolean \{ return this\.theme === theme && !this\.hasImageBackground\(\); \}/);
  assert.match(reader, /private contentBg\(\): string \{ return this\.hasTexture\(\) \|\| this\.hasImageBackground\(\) \? '#00000000' : this\.bg\(\); \}/);
  assert.match(reader, /private bodyFg\(\): string \{ if \(this\.hasImageBackground\(\)\) \{ return READER_IMAGE_INK; \}/);
  assert.match(reader, /private pageDark\(\): boolean \{ return this\.hasImageBackground\(\) \|\| readerThemeIsDark\(this\.theme\); \}/);
  assert.match(reader, /private pageTopColor\(\): string \{ return this\.hasImageBackground\(\) \? READER_IMAGE_WINDOW_BG : this\.bg\(\); \}/);
  assert.match(reader, /private pageTopInk\(top: string\): string \{\s*return this\.hasImageBackground\(\) \? READER_IMAGE_INK : ensureThemeContrast\(this\.tv\(\)\.text, top, 4\.5\);/);

  const backdrop = sliceBetween(reader, '@Builder imageBackdrop()', '@Builder customThemeChip()');
  assert.match(backdrop, /Image\(this\.backgroundImageUri\(\)\)\.width\('100%'\)\.height\('100%'\)\.objectFit\(ImageFit\.Cover\)/);
  assert.match(backdrop, /backgroundColor\(READER_IMAGE_SCRIM\)/);
  assert.match(backdrop, /\.hitTestBehavior\(HitTestMode\.None\)\.enabled\(false\)\.accessibilityLevel\('no-hide-descendants'\)/);

  const imageAt = reader.search(/if \(this\.hasImageBackground\(\)\) \{ this\.imageBackdrop\(\) \}\s*else if \(this\.hasTexture\(\)\) \{ this\.textureBackdrop\(\) \}/);
  assert.ok(imageAt > 0, 'build must render the photo branch first; otherwise the texture covers or replaces it');
  assert.ok(imageAt > reader.indexOf("id('readerFloatingListen')"), 'N130 floating listen controls must still be built before the full-screen backdrop');
  assert.match(reader, /\.id\('readerFloatingListen'\)/, 'N130 floating listen entry must stay present');
  assert.match(reader, /private chooseTheme\(theme: string\): void \{[\s\S]*?Library\.style\.theme = next; Library\.styleSave\(\)\.catch/, 'choosing a colour remains the persisted theme and removes the photo');
  assert.match(reader, /private applyCustomBackground\(color: string\): void \{[\s\S]*?\) \{ this\.customBgColor = hex; return; \}[\s\S]*?const theme = 'custom:' \+ hex;/, 'N129 draft/same-colour semantics stay intact');
});

test('N131 preference fields load/save with old-data defaults and a runnable PS5 device script covers photo lifecycle', () => {
  assert.match(books, /theme: string = 'paper';[\s\S]*?\/\/ N131: validated filename under filesDir\/reader-backgrounds; empty means no photo\.\s*backgroundImage: string = '';/);
  assert.match(library, /Library\.style\.theme = String\(await Library\.pref\.get\('theme', 'paper'\)\);[\s\S]*?Library\.style\.backgroundImage = String\(await Library\.pref\.get\('backgroundImage', ''\)\);/);
  assert.match(library, /await Library\.pref\.put\('backgroundImage', Library\.style\.backgroundImage\); await Library\.pref\.flush\(\);/);

  assert.equal(/[^\x00-\x7f]/.test(deviceScript), false, 'PS5 device script must stay ASCII-only for Windows PowerShell 5.1');
  for (const id of ['readingBgImport', 'readingStyleBack', 'readingStyleClose', 'readingTheme_custom', 'readerContent', 'readingBgImageActive']) {
    assert.ok(deviceScript.includes(id), 'N131 device script is missing UI target: ' + id);
  }
  assert.match(deviceScript, /PhotoPicker|picker/i);
  assert.match(deviceScript, /Start-ReaderApp/);
  assert.match(deviceScript, /force-stop com\.jianye\.reader/);
  assert.match(deviceScript, /readingStyleClose/);
  assert.match(deviceScript, /finally/);
  for (const key of ['linen', 'grain', 'fiber', 'wave', 'plaid', 'leaf']) {
    assert.ok(deviceScript.includes('readingTheme_texture-' + key), 'device script must inspect texture ' + key);
  }
});
