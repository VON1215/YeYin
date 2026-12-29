import fs from 'node:fs';
import vm from 'node:vm';
import {stripTypeScriptTypes} from 'node:module';
import {pluginHttpsHost} from '../entry/src/main/ets/service/PluginLoginContract.ts';
const src=fs.readFileSync(new URL('../entry/src/main/ets/service/PluginNetworkRoute.ts',import.meta.url),'utf8').replace(/^import .*;\r?\n/gm,'').replace(/^export /gm,'');
const ctx={pluginHttpsHost};
vm.runInNewContext(stripTypeScriptTypes(src)+';globalThis.api={pluginRequestOrigin,pluginNetworkMatch,pluginFixedConsentOrigins,pluginVoiceFixedOrigins,pluginKnownEdgeRoute,pluginEdgeRequestAllowed,pluginEdgeSampleRequestAllowed,pluginEdgeSampleHeadersAllowed,TRUSTED_EDGE_SAMPLE_DIGEST,VOICE_PREVIEW_SAMPLE,PLUGIN_ROUTE_PERMISSION_MESSAGE,PLUGIN_FIXED_PERMISSION_MESSAGE,PLUGIN_INVALID_ROUTE_MESSAGE,PLUGIN_UNSUPPORTED_NETWORK_MESSAGE,pluginPermissionFailure};',ctx);
export const pluginRouteFixture=ctx.api;
