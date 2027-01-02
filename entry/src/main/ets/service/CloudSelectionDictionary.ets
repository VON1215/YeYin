import { AnalysisProfile } from '../model/Analysis';
import { CLOUD_SELECTION_MAX, CloudSelectionEntry, cloudSelectionInput, cloudSelectionPrompt, parseCloudSelectionEntry } from '../model/CloudSelectionDictionary';
import { AnalysisClient } from './AnalysisClient';
import { RemoteSpeechConsent } from './RemoteSpeechConsent';
import { cloudSelectionBinding } from './CloudSelectionBinding';

export type CloudSelectionStatus = 'success' | 'permission' | 'unconfigured' | 'unavailable' | 'tooLong' | 'empty' | 'cancelled';

export class CloudSelectionLookup {
  status: CloudSelectionStatus;
  entry?: CloudSelectionEntry;
  approvalTicket: string = '';
  origin: string = '';
  constructor(status: CloudSelectionStatus) { this.status = status; }
}

export class CloudSelectionDictionary {
  // approvalTicket is supplied only by the visible, explicit "Enable cloud
  // lookup" action after this exact binding has been disclosed. No automatic
  // call can establish a new scope, including from a legacy translation grant.
  static async lookup(selected: string, language: string, active: () => boolean, approvalTicket: string = ''): Promise<CloudSelectionLookup> {
    if (!active()) { return new CloudSelectionLookup('cancelled'); }
    const input: string = cloudSelectionInput(selected);
    if (!input) { return new CloudSelectionLookup(selected.length > CLOUD_SELECTION_MAX ? 'tooLong' : 'empty'); }
    if (!RemoteSpeechConsent.transportSupported()) { return new CloudSelectionLookup('unavailable'); }
    try { await RemoteSpeechConsent.requireNetworkEnabled(); } catch (_) { return new CloudSelectionLookup('unavailable'); }
    if (!active()) { return new CloudSelectionLookup('cancelled'); }
    let profile: AnalysisProfile;
    try { profile = await AnalysisClient.active(); } catch (_) { return new CloudSelectionLookup('unconfigured'); }
    const activation: number = AnalysisClient.activationGeneration();
    const revision: number = RemoteSpeechConsent.generation();
    const current = (): boolean => active() && AnalysisClient.activationCurrent(activation) && RemoteSpeechConsent.current(revision);
    try {
      const endpoint: string = AnalysisClient.endpoint(profile.baseUrl, 'chat/completions');
      const origin: string = RemoteSpeechConsent.origin(endpoint);
      if (!origin) { return new CloudSelectionLookup('unavailable'); }
      const binding: string = await cloudSelectionBinding(profile, endpoint);
      if (!/^[0-9a-f]{64}$/.test(binding)) { return new CloudSelectionLookup('unavailable'); }
      const stillCurrent = async (): Promise<boolean> => {
        if (!current()) { return false; }
        try {
          const next = await AnalysisClient.active();
          return current() && next.id === profile.id && next.provider === profile.provider && next.model === profile.model &&
            AnalysisClient.endpoint(next.baseUrl, 'chat/completions') === endpoint;
        } catch (_) { return false; }
      };
      if (!await stillCurrent()) { return new CloudSelectionLookup('cancelled'); }
      const ticket: string = binding + ':' + revision + ':' + activation;
      if (!await RemoteSpeechConsent.allowed('translation', endpoint, binding)) {
        if (!approvalTicket || approvalTicket !== ticket) {
          const permission = new CloudSelectionLookup('permission');
          permission.approvalTicket = ticket; permission.origin = origin;
          return current() ? permission : new CloudSelectionLookup('cancelled');
        }
        if (!await RemoteSpeechConsent.approveSelectionTranslationScope(endpoint, binding, revision, stillCurrent)) {
          return new CloudSelectionLookup(current() ? 'unavailable' : 'cancelled');
        }
      }
      const guard = async (): Promise<void> => {
        if (!await stillCurrent()) { throw new Error('TRANSLATION_CANCELLED'); }
        await RemoteSpeechConsent.require('translation', endpoint, binding);
        if (!current()) { throw new Error('TRANSLATION_CANCELLED'); }
      };
      await guard();
      const raw: string = await AnalysisClient.completeSelectionDictionary(cloudSelectionPrompt(language), input, profile, binding, current, guard);
      if (!await stillCurrent()) { return new CloudSelectionLookup('cancelled'); }
      await guard();
      const entry = parseCloudSelectionEntry(raw);
      if (!entry) { return new CloudSelectionLookup('unavailable'); }
      const result = new CloudSelectionLookup('success'); result.entry = entry; return result;
    } catch (_) { return new CloudSelectionLookup(current() ? 'unavailable' : 'cancelled'); }
  }
}
