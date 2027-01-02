import { util } from '@kit.ArkTS';
import { cryptoFramework } from '@kit.CryptoArchitectureKit';
import { AnalysisProfile } from '../model/Analysis';
import { cloudSelectionBindingInput } from '../model/CloudSelectionDictionary';

/** No credential or selected text ever enters this persistent scope identity. */
export async function cloudSelectionBinding(profile: AnalysisProfile, endpoint: string): Promise<string> {
  const bytes = new util.TextEncoder().encodeInto(cloudSelectionBindingInput(profile.id, profile.provider, profile.model, endpoint));
  const md = cryptoFramework.createMd('SHA256');
  try {
    await md.update({ data: bytes });
    return Array.from((await md.digest()).data).map((v: number): string => v.toString(16).padStart(2, '0')).join('');
  } finally { bytes.fill(0); }
}
