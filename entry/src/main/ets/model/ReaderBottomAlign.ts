// N97: the reader no longer exposes a bottom-alignment switch. Alignment is
// always on; revision 2 migrates installations that had explicitly saved "off"
// in the earlier toggle builds so the new default takes effect everywhere.
export const READER_BOTTOM_ALIGN_REVISION: number = 2;

export class ReaderBottomAlignPreference {
  enabled: boolean = true;
  revision: number = READER_BOTTOM_ALIGN_REVISION;
  needsSave: boolean = false;
}

export function resolveReaderBottomAlignPreference(revisionValue: number, hasPreference: boolean, saved: boolean): ReaderBottomAlignPreference {
  const result = new ReaderBottomAlignPreference();
  const current = Number.isFinite(revisionValue) && revisionValue >= READER_BOTTOM_ALIGN_REVISION;
  result.revision = current ? Math.floor(revisionValue) : READER_BOTTOM_ALIGN_REVISION;
  result.enabled = true;
  result.needsSave = !current || !hasPreference || saved !== true || result.revision !== revisionValue;
  return result;
}
