import { util } from '@kit.ArkTS';
import { Library } from './Library';
import { ChineseConversionTable, addChineseEntries, convertToTraditional } from './ChineseConversion';

export class ChineseText {
  private static table?: ChineseConversionTable;
  private static loading?: Promise<ChineseConversionTable>;
  static async ensure(): Promise<ChineseConversionTable> {
    if (ChineseText.table) { return ChineseText.table; }
    if (!ChineseText.loading) {
      ChineseText.loading = ChineseText.load().catch((error: Error) => {
        ChineseText.loading = undefined;
        throw error;
      });
    }
    return await ChineseText.loading;
  }
  private static async load(): Promise<ChineseConversionTable> {
    const decoder = util.TextDecoder.create();
    const characters = decoder.decodeToString(await Library.context.resourceManager.getRawFileContent('chinese/s2t-characters.txt'));
    const phrases = decoder.decodeToString(await Library.context.resourceManager.getRawFileContent('chinese/s2t-phrases.txt'));
    const table = new ChineseConversionTable();
    addChineseEntries(table, characters, false);
    addChineseEntries(table, phrases, true);
    ChineseText.table = table;
    console.info('JYCONVERT characters=' + table.characters.size + ' phrases=' + table.phrases.size);
    return table;
  }
  static display(value: string): string {
    return ChineseText.table ? convertToTraditional(value, ChineseText.table).text : value;
  }
}
